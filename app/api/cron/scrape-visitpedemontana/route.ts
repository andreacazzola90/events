import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { createEventWithCalendar, scheduleCalendarDeliveries } from '../../../lib/google-calendar';
import { processEventLink } from '../../../../lib/event-processor';
import { savePosterFingerprint } from '../../../../lib/poster-fingerprint';
import { getBrowser, closeBrowser } from '../../../../lib/browser-vercel';
import { invalidatePublicEvents } from '../../../../lib/public-event-cache';
import { geocodeLocation } from '@/lib/geocoding';
import { scanTelegramQueue } from '../../../../lib/telegram-event-scanning';
import { scanPersonalTelegramSources } from '../../../../lib/personal-telegram-scanning';
import { findDuplicateEvent, lockEventDates } from '../../../../lib/event-duplicates';
import { getGroqRetryAt, GroqRateLimitError } from '../../../../lib/groq-rate-limit';
import { randomUUID } from 'node:crypto';
import {
  claimSourceRun,
  deferSourceRun,
  finishSourceRun,
  isRateLimitCoolingDown,
  mergeSourceResult,
  orderSourceRuns,
  rotateSourceRun,
  SOURCE_LEASE_MS,
  type SourceRunSnapshot,
} from '../../../../lib/cron-source-scheduler';

export const maxDuration = 300; // 5 minuti per il cron job

function getExternalIdFromUrl(url: string): string {
  try {
    const u = new URL(url);
    // Supporta URL hash-style: #/eventi/TRN/<uuid>/<slug>
    if (u.hash && u.hash.includes('/eventi/')) {
      const hashParts = u.hash.split('/').filter(Boolean);
      const hashTail = hashParts[hashParts.length - 1];
      if (hashTail) {
        return hashTail;
      }
    }

    const segments = u.pathname.split('/').filter(Boolean);
    // Usa l'ultimo segmento del path come id esterno (slug dell'evento)
    return segments[segments.length - 1] || url;
  } catch {
    return url;
  }
}

function buildOptionalRegex(raw: string | null | undefined): RegExp | null {
  if (!raw) {
    return null;
  }
  try {
    return new RegExp(raw, 'i');
  } catch {
    console.warn('[VisitPedemontana] Invalid regex ignored:', raw);
    return null;
  }
}

/**
 * Tries to click a cookie-consent "accept" button if one is visible on the page.
 * Silently ignores errors (banner not present, already dismissed, etc.).
 */
async function dismissCookieBanner(page: any): Promise<void> {
  const ACCEPT_SELECTORS = [
    '#iubenda-cs-accept-btn',
    '.iubenda-cs-accept-btn',
    "button[id*='accept']",
    "button[class*='accept']",
    "a[id*='accept']",
    "a[class*='accept']",
    '#CybotCookiebotDialogBodyLevelButtonLevelOptinAllowAll',
    "button[id*='cookie'][id*='accept']",
    '.cc-accept',
    '#accept-all',
  ];
  const ACCEPT_TEXT_RE = /^(accetta|accept all|accept|accetto|ok,?\s*accetto|ho capito|consenti tutto)$/i;
  try {
    for (const sel of ACCEPT_SELECTORS) {
      const el = await page.$(sel);
      if (el) {
        await el.click();
        await new Promise((r) => setTimeout(r, 600));
        return;
      }
    }
    // Fallback: match by visible button/link text
    const btns = await page.$$("button, a[role='button']");
    for (const btn of btns) {
      try {
        const text: string = await btn.evaluate((el: Element) => (el.textContent || '').trim());
        if (ACCEPT_TEXT_RE.test(text)) {
          await btn.click();
          await new Promise((r) => setTimeout(r, 600));
          return;
        }
      } catch { /* ignore */ }
    }
  } catch { /* banner not present or already dismissed */ }
}

function slugifyUrlPart(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120) || 'evento';
}

function buildVisitSchioEventUrl(listUrl: string, eventPayload: any): string | null {
  const eventId = String(eventPayload?.id || '').trim();
  if (!eventId) {
    return null;
  }

  const dbCode = String(eventPayload?.dbCode || 'TRN').trim() || 'TRN';
  const friendlyName = slugifyUrlPart(
    String(eventPayload?.urlFriendlyName || eventPayload?.name || eventId),
  );
  const baseWithoutHash = listUrl.split('#')[0];
  return `${baseWithoutHash}#/eventi/${encodeURIComponent(dbCode)}/${encodeURIComponent(eventId)}/${friendlyName}`;
}

type CronSourceConfig = {
  id: number | null;
  name: string;
  listUrl: string;
  eventLinkSelector: string;
  nextPageSelector: string | null;
  includePattern: string | null;
  excludePattern: string | null;
  waitMs: number;
  requestTimeoutMs: number;
  maxPages: number;
  maxLinksPerRun: number;
  nextApiPage: number;
  pendingEventLinks: string[];
  rateLimitRetryAt: number | null;
};

type ScheduledCronSource = {
  config: CronSourceConfig;
  run: SourceRunSnapshot;
};

const DEFAULT_SOURCE_CONFIG: CronSourceConfig = {
  id: null,
  name: 'default',
  listUrl:
    'https://www.visitschio.it/it/pages/eventi-del-territorio-della-pedemontana-veneta-e-colli#/eventi',
  eventLinkSelector: 'a[href*="#/eventi/"], a[href*="/eventi/"]',
  nextPageSelector: 'dw-gen-pagination',
  includePattern: '#/eventi/|/eventi/.+/.+',
  excludePattern: '#mm-|#menu|/it/eventi$|/it/eventi/[^/]+$|/users/|/maps|/search',
  // Angular + Deskline widget needs time to render and fire the API call
  waitMs: 8000,
  requestTimeoutMs: 90000,
  maxPages: 30,
  maxLinksPerRun: 600,
  nextApiPage: 0,
  pendingEventLinks: [],
  rateLimitRetryAt: null,
};

function toSourceConfig(row: any): CronSourceConfig {
  return {
    id: row?.id ?? null,
    name: row?.name || DEFAULT_SOURCE_CONFIG.name,
    listUrl: row?.listUrl || DEFAULT_SOURCE_CONFIG.listUrl,
    eventLinkSelector: row?.eventLinkSelector || DEFAULT_SOURCE_CONFIG.eventLinkSelector,
    nextPageSelector: row?.nextPageSelector || DEFAULT_SOURCE_CONFIG.nextPageSelector,
    includePattern: row?.includePattern || DEFAULT_SOURCE_CONFIG.includePattern,
    excludePattern: row?.excludePattern || DEFAULT_SOURCE_CONFIG.excludePattern,
    waitMs: Number(row?.waitMs) > 0 ? Number(row.waitMs) : DEFAULT_SOURCE_CONFIG.waitMs,
    requestTimeoutMs:
      Number(row?.requestTimeoutMs) > 0
        ? Number(row.requestTimeoutMs)
        : DEFAULT_SOURCE_CONFIG.requestTimeoutMs,
    maxPages: Number(row?.maxPages) > 0 ? Number(row.maxPages) : DEFAULT_SOURCE_CONFIG.maxPages,
    maxLinksPerRun:
      Number(row?.maxLinksPerRun) > 0
        ? Number(row.maxLinksPerRun)
        : DEFAULT_SOURCE_CONFIG.maxLinksPerRun,
    nextApiPage: Number.isInteger(row?.nextApiPage) && row.nextApiPage >= 0 ? row.nextApiPage : 0,
    pendingEventLinks: Array.isArray(row?.pendingEventLinks)
      ? row.pendingEventLinks.filter((url: unknown) => typeof url === 'string') : [],
    rateLimitRetryAt: typeof row?.rateLimitRetryAt === 'number' && Number.isFinite(row.rateLimitRetryAt) && row.rateLimitRetryAt > 0
      ? row.rateLimitRetryAt : null,
  };
}

/** Returns every active CronSource row, mapped to a scraper config.
 * Falls back to a single hardcoded default when the table is empty/unavailable,
 * so the job still runs even with no CronSource rows configured. */
async function resolveActiveSources(now: Date): Promise<ScheduledCronSource[]> {
  const cronSourceModel = (prisma as any).cronSource;
  let sourceConfigs = [DEFAULT_SOURCE_CONFIG];
  if (cronSourceModel) {
    try {
      const activeSources = await cronSourceModel.findMany({
        where: { isActive: true },
        orderBy: [{ updatedAt: 'desc' }],
      });
      if (Array.isArray(activeSources) && activeSources.length > 0) {
        sourceConfigs = activeSources.map(toSourceConfig);
      }
    } catch (error) {
      console.warn('[VisitPedemontana] Failed loading CronSource rows, using default source:', error);
    }
  }

  const sourceRunModel = (prisma as any).cronJobRun;
  const jobKeys = sourceConfigs.map(source => `scrape-source:${source.id ?? 'default'}`);
  try {
    await Promise.all(jobKeys.map(jobKey => sourceRunModel.upsert({
      where: { jobKey },
      update: {},
      create: { jobKey, status: 'queued', stateVersion: 0 },
    })));
    const persistedRuns = await sourceRunModel.findMany({
      where: { jobKey: { startsWith: 'scrape-source:' } },
      select: {
        jobKey: true,
        status: true,
        startedAt: true,
        finishedAt: true,
        resultJson: true,
        queuePositionAt: true,
        leaseOwner: true,
        leaseExpiresAt: true,
        stateVersion: true,
      },
    });
    const runsByKey = new Map<string, SourceRunSnapshot>(
      persistedRuns.map((run: any) => [run.jobKey, {
        jobKey: run.jobKey,
        status: run.status,
        startedAt: run.startedAt ?? now,
        finishedAt: run.finishedAt ?? null,
        resultJson: run.resultJson ?? null,
        queuePositionAt: run.queuePositionAt ?? null,
        leaseOwner: run.leaseOwner ?? null,
        leaseExpiresAt: run.leaseExpiresAt ?? null,
        stateVersion: Number.isInteger(run.stateVersion) ? run.stateVersion : 0,
      }]),
    );
    const ordered = orderSourceRuns(sourceConfigs, runsByKey);
    return ordered.map(({ source, run }) => {
      let previousResult: Record<string, unknown> = {};
      try {
        const parsed: unknown = run.resultJson ? JSON.parse(run.resultJson) : {};
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          previousResult = parsed as Record<string, unknown>;
        }
      } catch {
        // Keep the stored JSON untouched; malformed data cannot supply a checkpoint.
      }
      return {
        config: toSourceConfig({ ...source, ...previousResult }),
        run,
      };
    });
  } catch (error) {
    console.error('[VisitPedemontana] Failed loading source run state; refusing to scrape:', error);
    throw new Error('Source run state unavailable', { cause: error });
  }
}

function slugifyOrigin(name: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'visitpedemontana';
}

async function scrapeOneSource(
  sourceConfig: CronSourceConfig,
  today: Date,
  dryRun: boolean,
  deadline: number,
): Promise<Record<string, any>> {
  if (sourceConfig.rateLimitRetryAt && sourceConfig.rateLimitRetryAt > Date.now()) {
    return {
      status: 'partial',
      dryRun,
      message: 'Quota AI temporaneamente esaurita: sorgente rinviata al prossimo cron utile.',
      nextApiPage: sourceConfig.nextApiPage,
      pendingEventLinks: sourceConfig.pendingEventLinks,
      rateLimitRetryAt: sourceConfig.rateLimitRetryAt,
      deferred: sourceConfig.pendingEventLinks.length,
    };
  }
  let browser: any = null;
  let eventLinks: string[] = [];
  let collectionIncomplete = false;
  const collectionErrors: { url: string; error: string }[] = [];
  let nextApiPage = sourceConfig.nextApiPage;
  const collectionDeadline = deadline - 90_000;
  const remainingCollectionTime = () => Math.max(1, collectionDeadline - Date.now());
  const originTag = slugifyOrigin(sourceConfig.name);
  let rateLimitRetryAt: number | null = null;

  try {
    const listUrl = sourceConfig.listUrl;
    const includeRegex = buildOptionalRegex(sourceConfig.includePattern);
    const excludeRegex = buildOptionalRegex(sourceConfig.excludePattern);

    let listHost = 'www.visitschio.it';
    try {
      listHost = new URL(listUrl).host;
    } catch {
      // usa fallback
    }

    console.log('[VisitPedemontana] Using source config:', {
      name: sourceConfig.name,
      listUrl,
      eventLinkSelector: sourceConfig.eventLinkSelector,
      nextPageSelector: sourceConfig.nextPageSelector,
      maxPages: sourceConfig.maxPages,
      waitMs: sourceConfig.waitMs,
      requestTimeoutMs: sourceConfig.requestTimeoutMs,
      maxLinksPerRun: sourceConfig.maxLinksPerRun,
    });

    // 1. Apri la pagina lista eventi (con supporto alla paginazione)
    browser = await getBrowser({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
      timeout: Math.min(30_000, remainingCollectionTime()),
    });

    const page = await browser.newPage();
    await page.setUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
    );

    const baseListUrl = listUrl;
    const visitedPages = new Set<string>();
    const allEventLinks = new Set<string>(sourceConfig.pendingEventLinks);
    const desklineEventLinks = new Set<string>();
    let currentUrl = baseListUrl;
    const maxPages = sourceConfig.maxPages;
    let desklineEventsApiUrl: string | null = null;
    const desklineRequestHeaders: Record<string, string> = {};

    const collectDesklineEvents = (payload: any) => {
      // Deskline API can return events under different keys depending on the endpoint version
      const events = Array.isArray(payload?.events)
        ? payload.events
        : Array.isArray(payload?.data)
          ? payload.data
          : Array.isArray(payload?.records)
            ? payload.records
            : Array.isArray(payload?.items)
              ? payload.items
              : Array.isArray(payload?.results)
                ? payload.results
                : Array.isArray(payload)
                  ? payload
                  : [];
      for (const eventPayload of events) {
        const detailUrl = buildVisitSchioEventUrl(listUrl, eventPayload);
        if (detailUrl) {
          desklineEventLinks.add(detailUrl);
        }
      }
      return events.length;
    };

    page.on('request', (req: any) => {
      try {
        const url = String(req.url?.() || '');
        // Capture any Deskline API request for events
        const isDeskline = url.includes('deskline.net') || url.includes('webapi.deskline');
        const isEventsEndpoint = url.includes('/events') || url.includes('/Events');
        if (!isDeskline || !isEventsEndpoint) return;

        // Prefer a URL with pagination params (pageNo / pageSize)
        if (!desklineEventsApiUrl || url.includes('pageNo') || url.includes('pageSize')) {
          desklineEventsApiUrl = url;
        }
        const headers = req.headers?.() || {};
        const sourceHeader = headers['dw-source'] || headers['DW-Source'];
        const sessionHeader = headers['dw-sessionid'] || headers['DW-SessionId'];
        if (sourceHeader) desklineRequestHeaders['DW-Source'] = sourceHeader;
        if (sessionHeader) desklineRequestHeaders['DW-SessionId'] = sessionHeader;
      } catch {
        // ignore request parse errors
      }
    });

    page.on('response', async (response: any) => {
      try {
        const url = String(response.url?.() || '');
        const isDeskline = url.includes('deskline.net') || url.includes('webapi.deskline');
        const isEventsEndpoint = url.includes('/events') || url.includes('/Events');
        if (!isDeskline || !isEventsEndpoint) return;
        const payload = await response.json();
        const count = collectDesklineEvents(payload);
        if (count > 0) {
          console.log(`[VisitPedemontana] Captured ${count} events from Deskline API response.`);
        }
      } catch {
        // Ignore non-json or blocked responses.
      }
    });

    for (let pageIndex = 0; pageIndex < maxPages; pageIndex++) {
      if (Date.now() + 5000 >= collectionDeadline) {
        collectionIncomplete = true;
        break;
      }
      if (visitedPages.has(currentUrl)) {
        console.log(`[VisitPedemontana] Page already visited, stopping at ${currentUrl}`);
        break;
      }
      visitedPages.add(currentUrl);

      console.log(`[VisitPedemontana] Navigating to events list page ${pageIndex + 1}: ${currentUrl}`);
      // Use 'load' (DOMContentLoaded + resources) instead of networkidle2 to avoid premature
      // resolution before the Deskline widget fires its API call.
      await page.goto(currentUrl, {
        waitUntil: 'load',
        timeout: Math.min(sourceConfig.requestTimeoutMs, remainingCollectionTime()),
      });

      // iubenda and similar cookie banners load lazily — wait 2s before trying to dismiss
      await new Promise((r) => setTimeout(r, Math.min(2000, remainingCollectionTime())));
      await dismissCookieBanner(page);

      // Wait for the Deskline event listing web-component to appear in the DOM.
      // This signals that Angular bootstrapped and the widget is at least mounting.
      const DW_READY_SELECTORS = [
        'dw-event-listing',
        'dw-event-card',
        'dw-events-list',
        'a[href*="#/eventi/"]',
        'a[href*="/eventi/"]',
      ];
      let dwFound = false;
      for (const sel of DW_READY_SELECTORS) {
        if (Date.now() >= collectionDeadline) break;
        try {
          await page.waitForSelector(sel, { timeout: Math.min(5000, remainingCollectionTime()) });
          console.log(`[VisitPedemontana] Deskline component ready ("${sel}").`);
          dwFound = true;
          break;
        } catch {
          // try next selector
        }
      }
      if (!dwFound) {
        console.warn(`[VisitPedemontana] No Deskline component found; waiting ${sourceConfig.waitMs}ms for JS rendering.`);
      }
      // Extra wait for Angular change detection and widget API calls to complete
      await new Promise((resolve) => setTimeout(resolve, Math.min(
        dwFound ? sourceConfig.waitMs / 2 : sourceConfig.waitMs,
        remainingCollectionTime(),
      )));

      const { pageEventLinks, nextPageUrl, debugAnchors } = await page.evaluate(
        ({ eventLinkSelector, nextPageSelector, listHost }: { eventLinkSelector: string; nextPageSelector: string | null; listHost: string }) => {
        const origin = window.location.origin;
        const currentPageUrl = window.location.href;
        const toAbsolute = (href: string) => {
          try {
            return new URL(href, origin).toString();
          } catch {
            return href;
          }
        };

          // ─── Shadow-DOM-aware querySelectorAll ─────────────────────────────────
          // Deskline web-components (dw-event-card, dw-gen-pagination, …) render
          // their inner DOM inside a shadow root, which is invisible to the standard
          // document.querySelectorAll.  We recursively pierce every shadow root so
          // we can find both event <a> tags and pagination links.
          function deepQueryAll(root: Document | ShadowRoot | Element, sel: string): Element[] {
            const results: Element[] = Array.from(root.querySelectorAll(sel));
            // Walk every element that might host a shadow root
            const all = Array.from(root.querySelectorAll('*'));
            for (const el of all) {
              const sr = (el as Element & { shadowRoot: ShadowRoot | null }).shadowRoot;
              if (sr) {
                results.push(...deepQueryAll(sr, sel));
              }
            }
            return results;
          }

          // Collect event anchor candidates using both the custom selector and the
          // generic a[href], then pierce shadow roots.
          const selectorList: string[] = [];
          if (eventLinkSelector && eventLinkSelector !== 'a[href]') {
            // multi-selector string like 'a[href*="#/eventi/"], a[href*="/eventi/"]'
            for (const s of eventLinkSelector.split(',').map(s => s.trim())) {
              if (s) selectorList.push(s);
            }
          }
          selectorList.push('a[href]');

          const seenAnchors = new Set<HTMLAnchorElement>();
          for (const sel of selectorList) {
            for (const node of deepQueryAll(document, sel)) {
              const anchor = (node instanceof HTMLAnchorElement)
                ? node
                : node.closest?.('a[href]') as HTMLAnchorElement | null;
              if (anchor && !seenAnchors.has(anchor)) seenAnchors.add(anchor);
            }
          }
          const anchors = Array.from(seenAnchors);

          const urls = anchors
          .map(a => {
            try {
              return toAbsolute(a.href);
            } catch {
              return null;
            }
          })
          .filter((href): href is string => !!href)
          .filter(href => {
              if (href.startsWith('javascript:')) return false;
              if (href.startsWith('mailto:') || href.startsWith('tel:')) return false;
              if (href === '#' || href.endsWith('/#')) return false;
              if (href === currentPageUrl) return false;

              let parsed: URL;
              try {
                parsed = new URL(href);
              } catch {
                return false;
              }

              if (parsed.host !== listHost) return false;

              // Accept hash-style SPA routes AND classic path-based event URLs
              const isHashEventDetail = /#\/eventi\/[^/?#]+/i.test(parsed.hash);
              const isClassicEventDetail = /\/eventi\/[^/?#]+\/[^/?#]+/i.test(parsed.pathname);
              if (!isHashEventDetail && !isClassicEventDetail) return false;

              return true;
          });

          const FIRST_LAST_RE = /prima\s*pagina|ultima\s*pagina|first\s*page|last\s*page|go\s+to\s+first|go\s+to\s+last/i;

          let nextPageUrl: string | null = null;

          // Helper: resolve next page from a pagination container element
          const resolveNextFromContainer = (container: Element): string | null => {
            // 1. rel="next"
            const relN = container.querySelector<HTMLAnchorElement>('a[rel="next"]');
            if (relN?.href) return toAbsolute(relN.href);

            // 2. Numbered: find active page, then page+1
            const active = container.querySelector<HTMLElement>(
              '.active > a, a.active, [aria-current="page"]',
            );
            if (active) {
              const curNum = parseInt((active.textContent || '').trim(), 10);
              if (!isNaN(curNum)) {
                for (const a of Array.from(container.querySelectorAll<HTMLAnchorElement>('a[href]'))) {
                  if (parseInt((a.textContent || '').trim(), 10) === curNum + 1) {
                    return toAbsolute(a.href);
                  }
                }
              }
            }

            // 3. URL-based current page fallback
            const pageMatch = window.location.href.match(/[?&]page=(\d+)|\/page\/(\d+)/i);
            const curPage = pageMatch ? parseInt(pageMatch[1] || pageMatch[2], 10) : 1;
            for (const a of Array.from(container.querySelectorAll<HTMLAnchorElement>('a[href]'))) {
              if (parseInt((a.textContent || '').trim(), 10) === curPage + 1) {
                return toAbsolute(a.href);
              }
            }

            // 4. Arrow links — exclude first/last page double arrows
            for (const a of Array.from(container.querySelectorAll<HTMLAnchorElement>('a[href]'))) {
              const txt = (a.textContent || '').trim();
              const aria = (a.getAttribute('aria-label') || '').trim();
              if (FIRST_LAST_RE.test(aria) || FIRST_LAST_RE.test(txt)) continue;
              const svgType = a.querySelector('svg')?.getAttribute('type') || '';
              if (/double/i.test(svgType)) continue;
              if (/successiv|prossim|avanti|›|»/i.test(txt) || /successiv|prossim|next/i.test(aria)) {
                return toAbsolute(a.href);
              }
            }
            return null;
          };

          if (nextPageSelector) {
            // Try light DOM first, then pierce shadow roots (needed for <dw-gen-pagination>)
            let container: Element | null = document.querySelector(nextPageSelector);
            if (!container) {
              const found = deepQueryAll(document, nextPageSelector);
              container = found[0] ?? null;
            }
            if (container) {
              if (container instanceof HTMLAnchorElement && container.href && !container.href.endsWith('#')) {
                nextPageUrl = toAbsolute(container.href);
              } else {
                // Also search INSIDE the shadow root of the pagination component
                const paginationRoot = (container as Element & { shadowRoot: ShadowRoot | null }).shadowRoot ?? container;
                nextPageUrl = resolveNextFromContainer(paginationRoot as Element);
                if (!nextPageUrl) nextPageUrl = resolveNextFromContainer(container);
              }
            }
          }

          if (!nextPageUrl) {
            // Fallback: any a[rel="next"] in light or shadow DOM
            const relAnchors = deepQueryAll(document, 'a[rel="next"]') as HTMLAnchorElement[];
            const relNext = relAnchors.find(a => a.href && !a.href.endsWith('#'));
            if (relNext?.href) {
              nextPageUrl = toAbsolute(relNext.href);
            }
          }

          return {
            pageEventLinks: Array.from(new Set(urls)),
            nextPageUrl,
            debugAnchors: anchors.slice(0, 20).map(a => a.href),
          };
        },
        {
          eventLinkSelector: sourceConfig.eventLinkSelector,
          nextPageSelector: sourceConfig.nextPageSelector,
          listHost,
        },
      );

      const pageLinksSet = new Set<string>((pageEventLinks as string[]) || []);

      // Fallback: su alcune build/headless i link SPA possono non comparire come anchor standard.
      if (pageLinksSet.size < 5) {
        const html = await page.content();
        const baseWithoutHash = currentUrl.split('#')[0];

        const hashMatches =
          html.match(/#\/eventi\/[A-Za-z0-9_-]+\/[A-Za-z0-9-]+\/[A-Za-z0-9-]+/g) || [];
        for (const hashPath of hashMatches) {
          pageLinksSet.add(`${baseWithoutHash}${hashPath}`);
        }

        const escapedHost = listHost.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const classicRegex = new RegExp(
          `https?:\\/\\/${escapedHost}\\/it\\/eventi\\/[^\\s\"'<>]+\\/[^\\s\"'<>]+`,
          'g',
        );
        const classicMatches = html.match(classicRegex) || [];
        for (const absoluteUrl of classicMatches) {
          pageLinksSet.add(absoluteUrl);
        }

        if (hashMatches.length > 0 || classicMatches.length > 0) {
          console.log(
            `[VisitPedemontana] Fallback extracted ${hashMatches.length + classicMatches.length} links from HTML source.`,
          );
        }
      }

      pageLinksSet.forEach((url: string) => allEventLinks.add(url));

      if (pageEventLinks.length === 0) {
        console.log('[VisitPedemontana] No event links extracted on this page. Sample anchors:', debugAnchors);
      } else {
        console.log(`[VisitPedemontana] Extracted ${pageEventLinks.length} event candidate links on this page.`);
      }

      if (!nextPageUrl) {
        console.log('[VisitPedemontana] No next page link found, stopping pagination.');
        break;
      }

      currentUrl = nextPageUrl;
    }

    // Fallback affidabile: usa direttamente l'API Deskline catturata dalla pagina per paginare tutti gli eventi.
    if (desklineEventsApiUrl && desklineRequestHeaders['DW-Source'] && desklineRequestHeaders['DW-SessionId']) {
      try {
        const templateUrl = new URL(desklineEventsApiUrl);
        const pageSize = Math.max(1, Number(templateUrl.searchParams.get('pageSize') || '24'));
        const sourceOrigin = new URL(listUrl).origin;

        for (let pagesFetched = 0; pagesFetched < 80; pagesFetched++) {
          if (Date.now() + 5000 >= collectionDeadline) {
            collectionIncomplete = true;
            break;
          }
          const pageNo = nextApiPage;
          const apiUrl = new URL(templateUrl.toString());
          apiUrl.searchParams.set('pageNo', String(pageNo));
          apiUrl.searchParams.set('pageSize', String(pageSize));

          const apiRes = await fetch(apiUrl.toString(), {
            signal: AbortSignal.timeout(Math.min(10_000, remainingCollectionTime())),
            headers: {
              'DW-Source': desklineRequestHeaders['DW-Source'],
              'DW-SessionId': desklineRequestHeaders['DW-SessionId'],
              Accept: 'application/json',
              Referer: listUrl,
              Origin: sourceOrigin,
            },
          });

          if (!apiRes.ok) {
            collectionIncomplete = true;
            collectionErrors.push({ url: apiUrl.toString(), error: `Deskline API HTTP ${apiRes.status}` });
            console.warn(`[VisitPedemontana] Deskline API pagination stopped at page ${pageNo}. Status: ${apiRes.status}`);
            break;
          }

          const payload = await apiRes.json();
          const eventsCount = collectDesklineEvents(payload);
          if (eventsCount === 0) {
            nextApiPage = 0;
            break;
          }

          if (eventsCount < pageSize) {
            nextApiPage = 0;
            break;
          }
          nextApiPage += 1;
          if (pagesFetched === 79) collectionIncomplete = true;
        }
      } catch (error) {
        collectionIncomplete = true;
        collectionErrors.push({ url: listUrl, error: error instanceof Error ? error.message : 'Deskline API pagination failed' });
        console.warn('[VisitPedemontana] Deskline API pagination fallback failed:', error);
      }
    }

    if (desklineEventLinks.size > 0) {
      desklineEventLinks.forEach((url) => allEventLinks.add(url));
      console.log(`[VisitPedemontana] Added ${desklineEventLinks.size} links from Deskline API.`);
    }

    eventLinks = Array.from(allEventLinks).filter((url) => {
      if (includeRegex && !includeRegex.test(url)) {
        return false;
      }
      if (excludeRegex && excludeRegex.test(url)) {
        return false;
      }
      return true;
    });

    console.log(`VisitPedemontana: collected ${eventLinks.length} potential event links across ${visitedPages.size} page(s).`);

    await closeBrowser(browser);
    browser = null;

    // 3. Filtra gli eventi già presenti (usa sourceUrl come ID esterno)
    const existingEvents = await prisma.event.findMany({
      where: {
        sourceUrl: { in: eventLinks },
      },
      select: { sourceUrl: true },
    });

    const existingUrls = new Set(
      existingEvents
        .map((e: { sourceUrl: string | null }) => e.sourceUrl)
        .filter(Boolean) as string[],
    );
    const pendingLinks = eventLinks.filter(url => !existingUrls.has(url));
    const newEventLinks = pendingLinks.slice(0, sourceConfig.maxLinksPerRun);

    console.log(`VisitPedemontana: ${newEventLinks.length} new events to process.`);

    // 4. Processa i nuovi eventi uno per volta
    const processedEvents: number[] = [];
    const processedEventDetails: {
      id: number;
      title: string;
      date: string;
      time: string;
      location: string;
      sourceUrl: string | null;
    }[] = [];
    const duplicateEvents: {
      title: string;
      date: string;
      existingId: number;
    }[] = [];
    const dryRunStats = {
      wouldSave: 0,
      skippedPast: 0,
      skippedDuplicateByFields: 0,
    };
    const errors: { url: string; error: string }[] = [...collectionErrors];
    const linkSummary: { url: string; visited: boolean; status: 'pending' | 'saved' | 'no-new-events' | 'error' | 'deferred' }[] =
      newEventLinks.map(url => ({ url, visited: false, status: 'pending' }));

    for (const url of newEventLinks) {
      if (Date.now() + 60_000 >= deadline) break;
      const summaryEntry = linkSummary.find(entry => entry.url === url) ||
        (() => {
          const entry = { url, visited: false, status: 'pending' as const };
          linkSummary.push(entry);
          return entry;
        })();

      let savedForThisUrl = false;
      try {
        const result = await processEventLink(url, { verbose: false });

        if (result.events && result.events.length > 0) {
          for (const eventData of result.events) {
            const duplicateCandidate = { ...eventData, imageUrl: eventData.posterFingerprint ? eventData.imageUrl : undefined };
            // Filtra gli eventi già passati (in base alla data estratta)
            if (eventData.date) {
              const eventDate = new Date(eventData.date);
              if (!isNaN(eventDate.getTime())) {
                const eventDay = new Date(eventDate);
                eventDay.setHours(0, 0, 0, 0);
                if (eventDay < today) {
                  if (dryRun) {
                    dryRunStats.skippedPast += 1;
                  }
                  continue;
                }
              }
            }

            // Duplicate check by title + date + location
            const candidateTitle = eventData.title || 'Senza titolo';
            const candidateDate = eventData.date || '';
            const candidateLocation = eventData.location || '';
            if (candidateTitle && candidateDate && candidateLocation) {
              const existing = await prisma.event.findFirst({
                where: {
                  title: candidateTitle,
                  date: candidateDate,
                  location: candidateLocation,
                },
              }) || await findDuplicateEvent(duplicateCandidate);
              if (existing) {
                duplicateEvents.push({ title: candidateTitle, date: candidateDate, existingId: existing.id });
                if (dryRun) {
                  dryRunStats.skippedDuplicateByFields += 1;
                }
                continue;
              }
            }

            if (dryRun) {
              dryRunStats.wouldSave += 1;
              continue;
            }

            let latitude: number | null = null;
            let longitude: number | null = null;
            if (eventData.location) {
              const coords = await geocodeLocation(eventData.location);
              latitude = coords.latitude;
              longitude = coords.longitude;
            }

            const publication = await prisma.$transaction(async tx => {
              await lockEventDates(tx, [candidateDate]);
              const duplicate = await tx.event.findFirst({ where: { title: candidateTitle, date: candidateDate, location: candidateLocation } }) ||
                await findDuplicateEvent({ ...duplicateCandidate, title: candidateTitle, date: candidateDate }, tx);
              if (duplicate) return { saved: null, duplicate };
              const saved = await createEventWithCalendar({
              data: {
                title: eventData.title || 'Senza titolo',
                description: eventData.description || '',
                date: eventData.date || '',
                time: eventData.time || '',
                location: eventData.location || '',
                latitude,
                longitude,
                organizer: eventData.organizer || '',
                category: (eventData.category || 'other').toLowerCase().trim(),
                price: eventData.price || '',
                rawText: '',
                imageUrl: eventData.imageUrl,
                // Usa SEMPRE l'URL sorgente come chiave per deduplicare run futuri
                sourceUrl: url,
                externalId: getExternalIdFromUrl(url),
                origin: originTag,
              } as any,
              }, tx);
              await savePosterFingerprint(tx, saved.id, eventData.posterFingerprint);
              return { saved, duplicate: null };
            }, { maxWait: 2_000, timeout: 15_000 });
            if (!publication.saved) {
              duplicateEvents.push({ title: candidateTitle, date: candidateDate, existingId: publication.duplicate.id });
              continue;
            }
            const savedEvent = publication.saved;

            processedEvents.push(savedEvent.id);
            processedEventDetails.push({
              id: savedEvent.id,
              title: savedEvent.title,
              date: savedEvent.date,
              time: savedEvent.time,
              location: savedEvent.location,
              sourceUrl: savedEvent.sourceUrl,
            });
            savedForThisUrl = true;
          }
        }
        summaryEntry.visited = true;
        summaryEntry.status = savedForThisUrl ? 'saved' : 'no-new-events';
      } catch (error) {
        const retryAt = error instanceof GroqRateLimitError ? error.retryAt : getGroqRetryAt(error, Date.now());
        if (retryAt !== null) {
          rateLimitRetryAt = retryAt;
          summaryEntry.visited = true;
          summaryEntry.status = 'deferred';
          console.warn('[VisitPedemontana] AI quota busy; preserving remaining links', { retryAt });
          break;
        }
        console.error(`[VisitPedemontana] Error processing ${url}:`, {
          name: error instanceof Error ? error.name : 'Error',
          message: error instanceof Error ? error.message : 'Unknown error',
        });
        errors.push({ url, error: error instanceof Error ? error.message : 'Unknown error' });
        summaryEntry.visited = true;
        summaryEntry.status = 'error';
      }
    }

    // 5. Revalidate cache se abbiamo nuovi eventi
    if (!dryRun && processedEvents.length > 0) {
      scheduleCalendarDeliveries();
      invalidatePublicEvents();
    }

    console.log(`[VisitPedemontana] Scraping summary for "${sourceConfig.name}" (per link):`);
    try {
      console.table(linkSummary);
    } catch {
      console.log(JSON.stringify(linkSummary, null, 2));
    }

    const pendingEventLinks = [
      ...linkSummary.filter(entry => !entry.visited || entry.status === 'deferred').map(entry => entry.url),
      ...pendingLinks.slice(sourceConfig.maxLinksPerRun),
    ];
    const deferred = pendingEventLinks.length;
    return {
      status: errors.length > 0 ? 'partial-error' :
        deferred > 0 || collectionIncomplete ? 'partial' : dryRun ? 'dry-run' : 'success',
      dryRun,
      deferred,
      collectionIncomplete,
      nextApiPage: dryRun ? sourceConfig.nextApiPage : nextApiPage,
      pendingEventLinks: dryRun ? sourceConfig.pendingEventLinks : pendingEventLinks,
      rateLimitRetryAt: dryRun ? sourceConfig.rateLimitRetryAt : rateLimitRetryAt,
      ...(rateLimitRetryAt ? { message: 'Quota AI temporaneamente esaurita: link conservati per il prossimo cron utile.' } : {}),
      found: eventLinks.length,
      new: newEventLinks.length,
      processed: dryRun ? dryRunStats.wouldSave : processedEvents.length,
      events: processedEventDetails,
      duplicates: duplicateEvents,
      dryRunStats: dryRun ? dryRunStats : undefined,
      errors: errors.length > 0 ? errors : undefined,
      links: linkSummary,
    };
  } catch (error) {
    console.error(`[VisitPedemontana] Cron job failed for source "${sourceConfig.name}":`, error);
    if (browser) await closeBrowser(browser);
    return {
      status: 'error',
      message: error instanceof Error ? error.message : 'Unknown error',
      nextApiPage: sourceConfig.nextApiPage,
      pendingEventLinks: sourceConfig.pendingEventLinks,
      rateLimitRetryAt: sourceConfig.rateLimitRetryAt,
    };
  }
}

export async function GET(request: NextRequest) {
  // Controllo del secret per il cron (stessa logica di scrape-visitschio)
  const authHeader = request.headers.get('authorization');
  const secrets = [process.env.CRON_SECRET_KEY].filter(Boolean);
  if (!secrets.some(secret => authHeader === `Bearer ${secret}`)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  console.log('--- STARTING VISITPEDEMONTANA SCRAPER CRON JOB ---');
  const dryRun = request.nextUrl.searchParams.get('dryRun') === '1';
  const runStartedAt = Date.now();
  const aggregateStartedAt = new Date(runStartedAt);
  const TIME_BUDGET_MS = 260_000;
  const MIN_SOURCE_BUDGET_MS = 120_000;
  const runDeadline = runStartedAt + TIME_BUDGET_MS;
  const webDeadline = runDeadline - 15_000;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  let sources: ScheduledCronSource[];
  try {
    sources = await resolveActiveSources(new Date(runStartedAt));
  } catch {
    return NextResponse.json({ error: 'Source run state unavailable' }, { status: 503 });
  }

  const telegramWork = scanTelegramQueue({ dryRun, deadline: Math.min(runStartedAt + 90_000, runDeadline - 5_000) })
    .catch(() => ({ status: 'partial-error', dryRun, error: 'telegram_processing_unavailable', published: 0 }));
  const personalTelegramWork = scanPersonalTelegramSources({
    dryRun, deadline: Math.min(runStartedAt + 60_000, runDeadline - 10_000),
  }).catch(() => ({
    status: 'partial-error', dryRun, error: 'personal_telegram_processing_unavailable',
    sources: 0, visited: 0, queued: 0, published: 0, duplicates: 0, discarded: 0,
    retried: 0, failed: 0, wouldPublish: 0, deferred: 0, imageOmitted: 0, ocrErrors: 0,
  }));
  try {
    await prisma.cronJobRun.upsert({
      where: { jobKey: 'visitpedemontana' },
      update: { status: 'running', startedAt: aggregateStartedAt, finishedAt: null },
      create: { jobKey: 'visitpedemontana', status: 'running', startedAt: aggregateStartedAt },
    });
  } catch (error) {
    console.warn('[VisitPedemontana] Failed recording aggregate start:', error);
  }

  console.log(`[VisitPedemontana] Resolved ${sources.length} active source(s): ${sources.map(s => s.config.name).join(', ')}`);

  const results: Record<string, any>[] = [];
  let sourcesProcessed = 0;
  const sourceRunModel = (prisma as any).cronJobRun;
  const allSourceRuns = sources.map(item => item.run);
  const processedSourceRuns: SourceRunSnapshot[] = [];

  for (const [sourceIndex, scheduledSource] of sources.entries()) {
    const source = scheduledSource.config;
    const sourceRun = scheduledSource.run;
    const checkpoint = {
      nextApiPage: source.nextApiPage,
      pendingEventLinks: source.pendingEventLinks,
      rateLimitRetryAt: source.rateLimitRetryAt,
    };
    const jobKey = sourceRun.jobKey;
    const cooldown = isRateLimitCoolingDown(sourceRun.resultJson, new Date());
    if (cooldown || (source.rateLimitRetryAt && source.rateLimitRetryAt > Date.now())) {
      const partialResult = {
        sourceId: source.id,
        sourceName: source.name,
        sourceUrl: source.listUrl,
        status: 'partial',
        message: 'Quota AI temporaneamente esaurita: sorgente rinviata al prossimo cron utile.',
        ...checkpoint,
        deferred: source.pendingEventLinks.length,
      };
      results.push(partialResult);
      const rotatedAt = await rotateSourceRun(sourceRunModel, sourceRun, allSourceRuns, new Date());
      if (rotatedAt) {
        sourceRun.queuePositionAt = rotatedAt;
        sourceRun.stateVersion += 1;
      }
      continue;
    }

    const availableTime = webDeadline - Date.now();
    if (availableTime < MIN_SOURCE_BUDGET_MS) {
      console.warn(`[VisitPedemontana] Time budget exceeded, skipping remaining source: ${source.name}`);
      const skippedAt = new Date();
      const skippedResult = {
        sourceId: source.id,
        sourceName: source.name,
        sourceUrl: source.listUrl,
        status: 'skipped',
        message: 'Time budget exceeded for this run',
        ...checkpoint,
      };
      results.push(skippedResult);
      const rotatedAt = await deferSourceRun(sourceRunModel, sourceRun, skippedResult, allSourceRuns, skippedAt);
      if (rotatedAt) {
        sourceRun.status = 'skipped';
        sourceRun.finishedAt = skippedAt;
        sourceRun.queuePositionAt = rotatedAt;
        sourceRun.resultJson = mergeSourceResult(sourceRun.resultJson, skippedResult);
        sourceRun.stateVersion += 1;
      }
      continue;
    }

    const sourcesWithinBudget = Math.min(
      sources.length - sourceIndex,
      Math.floor(availableTime / MIN_SOURCE_BUDGET_MS),
    );
    const sourceDeadline = Date.now() + Math.floor(availableTime / sourcesWithinBudget);
    const sourceStartedAt = new Date();
    const leaseOwner = randomUUID();
    const claimedVersion = await claimSourceRun(sourceRunModel, sourceRun, leaseOwner, sourceStartedAt);
    if (claimedVersion === null) {
      results.push({
        sourceId: source.id,
        sourceName: source.name,
        status: 'skipped',
        message: 'Source lease is active or its state changed; retry on the next daily cron.',
        ...checkpoint,
      });
      continue;
    }
    sourceRun.status = 'running';
    sourceRun.startedAt = sourceStartedAt;
    sourceRun.finishedAt = null;
    sourceRun.leaseOwner = leaseOwner;
    sourceRun.leaseExpiresAt = new Date(sourceStartedAt.getTime() + SOURCE_LEASE_MS);
    sourceRun.stateVersion = claimedVersion;
    processedSourceRuns.push(sourceRun);

    try {
      sourcesProcessed += 1;
      const result = await scrapeOneSource(source, today, dryRun, sourceDeadline);
      result.sourceName = source.name;
      result.sourceUrl = source.listUrl;
      results.push({ sourceId: source.id, ...result });
      const finishedAt = new Date();
      const saved = await finishSourceRun(
        sourceRunModel, sourceRun, leaseOwner, claimedVersion, result, finishedAt,
      );
      if (saved.count === 1) {
        sourceRun.status = ['error', 'partial-error'].includes(result.status) ? 'failed' : 'completed';
        sourceRun.finishedAt = finishedAt;
        sourceRun.resultJson = mergeSourceResult(sourceRun.resultJson, result);
        sourceRun.queuePositionAt = saved.queuePositionAt;
        sourceRun.leaseOwner = null;
        sourceRun.leaseExpiresAt = null;
        sourceRun.stateVersion += 1;
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      console.error(`[VisitPedemontana] Source "${source.name}" failed:`, error);
      const failedResult = {
        status: 'error',
        message,
        sourceName: source.name,
        sourceUrl: source.listUrl,
        ...checkpoint,
      };
      results.push({ sourceId: source.id, ...failedResult });
      try {
        const finishedAt = new Date();
        const saved = await finishSourceRun(
          sourceRunModel, sourceRun, leaseOwner, claimedVersion, failedResult, finishedAt,
        );
        if (saved.count === 1) {
          sourceRun.status = 'failed';
          sourceRun.finishedAt = finishedAt;
          sourceRun.resultJson = mergeSourceResult(sourceRun.resultJson, failedResult);
          sourceRun.queuePositionAt = saved.queuePositionAt;
          sourceRun.leaseOwner = null;
          sourceRun.leaseExpiresAt = null;
          sourceRun.stateVersion += 1;
        }
      } catch (recordError) {
        console.error(`[VisitPedemontana] Failed recording error for source "${source.name}":`, recordError);
      }
    }
  }

  for (const sourceRun of processedSourceRuns) {
    if (!sourceRun.queuePositionAt) continue;
    const rotatedAt = await rotateSourceRun(sourceRunModel, sourceRun, allSourceRuns, new Date());
    if (rotatedAt) {
      sourceRun.queuePositionAt = rotatedAt;
      sourceRun.stateVersion += 1;
    }
  }

  const telegram = await telegramWork;
  const personalTelegram = await personalTelegramWork;
  if (!dryRun && (telegram.published > 0 || personalTelegram.published > 0)) {
    scheduleCalendarDeliveries();
    invalidatePublicEvents();
  }
  const allResults = [...results, telegram, personalTelegram];
  const overallStatus = allResults.some(r => ['error', 'partial-error'].includes(r.status))
    ? 'partial-error'
    : allResults.some(r => ['partial', 'skipped'].includes(r.status)) ? 'partial' : 'success';

  const response = {
    status: overallStatus,
    dryRun,
    sourcesProcessed,
    sources: results,
    telegram,
    personalTelegram,
  };
  try {
    await prisma.cronJobRun.updateMany({
      where: { jobKey: 'visitpedemontana', startedAt: aggregateStartedAt },
      data: {
        status: ['partial', 'partial-error'].includes(overallStatus) ? 'failed' : 'completed',
        finishedAt: new Date(),
        resultJson: JSON.stringify(response),
      },
    });
  } catch (error) {
    console.warn('[VisitPedemontana] Failed recording aggregate result:', error);
  }
  return NextResponse.json(response);
}
