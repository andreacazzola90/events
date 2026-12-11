import { NextRequest, NextResponse } from "next/server";
import { ImageResponse } from "next/og";
import { createElement } from "react";
import sharp from "sharp";
import { prisma } from "@/lib/prisma";
import { getSupabaseClient } from "@/lib/supabase";
import {
  DEFAULT_GRAPH_API_VERSION,
  DEFAULT_INSTAGRAM_STORY_SCHEDULE,
  INSTAGRAM_STORY_TIMEZONE,
  decryptInstagramToken,
  getDueStorySlot,
  type InstagramStorySettingsRecord,
} from "../../../../lib/instagram-story-settings";
import {
  decryptInstagramToken as decryptScanToken,
  hasFacebookPublishPermission,
  InstagramScanError,
  resolveFacebookPageAccessToken,
  verifyInstagramPublishingAccount,
} from "../../../../lib/instagram-scan-connection";
import { buildWeeklyEventsCaption } from "../../../../lib/weekly-social-caption";

export const maxDuration = 300;

type StoryEvent = {
  id: number;
  title: string;
  date: string;
  isoDate?: string;
  time: string;
  location: string;
  category?: string | null;
  organizer?: string | null;
  imageUrl?: string | null;
};

type StoryEventWithDate = StoryEvent & { parsedDate: Date | null };

type InstagramPublishResult = {
  containerId: string;
  mediaId: string;
};

type InstagramCredentials = {
  igUserId: string;
  /** Long-lived user token from OAuth (or legacy manual credentials). */
  accessToken: string;
  graphApiVersion: string;
  facebookPageId: string | null;
  facebookPageName: string | null;
  /** null = unknown (legacy credentials): checked live before the Facebook post. */
  pagesManagePostsGranted: boolean | null;
};

type ChannelResult = {
  published: boolean;
  mediaId?: string;
  postId?: string;
  containerId?: string;
  skipped?: boolean;
  reason?: string;
  error?: string;
};

/** Canali pubblicabili singolarmente dal tab Instagram del profilo. */
type PublishChannel = "post" | "facebook" | "story";
const PUBLISH_CHANNELS: PublishChannel[] = ["post", "facebook", "story"];

function parseEventDate(value: string): Date | null {
  if (!value) return null;

  if (/^\d{2}\/\d{2}\/\d{4}$/.test(value)) {
    const [day, month, year] = value
      .split("/")
      .map((part) => parseInt(part, 10));
    const parsed = new Date(year, month - 1, day);
    parsed.setHours(0, 0, 0, 0);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value
      .split("-")
      .map((part) => parseInt(part, 10));
    const parsed = new Date(year, month - 1, day);
    parsed.setHours(0, 0, 0, 0);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  parsed.setHours(0, 0, 0, 0);
  return parsed;
}

function toIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getStoryWindowFromDate(reference: Date): { start: Date; end: Date } {
  const base = new Date(reference);
  base.setHours(0, 0, 0, 0);

  const dayOfWeek = base.getDay();
  const daysUntilThursday = (4 - dayOfWeek + 7) % 7;
  const start = new Date(base);
  start.setDate(base.getDate() + daysUntilThursday);

  const end = new Date(start);
  end.setDate(start.getDate() + 6);

  return { start, end };
}

function truncateText(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  return `${text.slice(0, Math.max(0, maxLength - 1)).trim()}…`;
}

function formatDateLabel(date: Date): string {
  return new Intl.DateTimeFormat("it-IT", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
  }).format(date);
}

const STORY_WIDTH = 1080;
const STORY_HEIGHT = 1920;
const LIST_TOP = 270;
const LIST_BOTTOM = 1775;
const HEADING_HEIGHT = 54;
const ROW_HEIGHT = 104;
const THUMB_SIZE = 88;
const THUMB_MAX_BYTES = 8 * 1024 * 1024;
const COMPACT_HEADING_HEIGHT = 36;

type StoryBlock =
  | { kind: "heading"; text: string }
  | { kind: "event"; event: StoryEvent };

type StoryLayout = {
  blocks: StoryBlock[];
  headingHeight: number;
  rowHeight: number;
  headingFontSize: number;
  titleFontSize: number;
  detailsFontSize: number;
  includeThumbnails: boolean;
};

/** Fits every date heading and event row in the available height. */
function layoutStoryBlocks(events: StoryEvent[]): StoryLayout {
  const blocks: StoryBlock[] = [];
  const budget = LIST_BOTTOM - LIST_TOP;
  const dateGroups = events.reduce(
    (count, event, index) => count + (index === 0 || event.date !== events[index - 1].date ? 1 : 0),
    0,
  );
  const fitsStandardLayout = events.length * ROW_HEIGHT + dateGroups * HEADING_HEIGHT <= budget;
  const includeThumbnails = fitsStandardLayout;
  const headingHeight = fitsStandardLayout ? HEADING_HEIGHT : COMPACT_HEADING_HEIGHT;
  const rowHeight = fitsStandardLayout
    ? ROW_HEIGHT
    : Math.max(1, Math.floor((budget - dateGroups * headingHeight) / Math.max(events.length, 1)));
  const headingFontSize = fitsStandardLayout ? 30 : Math.min(24, Math.floor(headingHeight * 0.65));
  const titleFontSize = fitsStandardLayout ? 30 : Math.max(10, Math.min(30, Math.floor(rowHeight * 0.48)));
  const detailsFontSize = fitsStandardLayout
    ? 23
    : rowHeight >= 38
      ? Math.max(10, Math.floor(titleFontSize * 0.4))
      : 0;
  let currentDate: string | null = null;

  for (const event of events) {
    const needsHeading = event.date !== currentDate;

    if (needsHeading) {
      const dateObj = parseEventDate(event.date);
      blocks.push({
        kind: "heading",
        text: (dateObj ? formatDateLabel(dateObj) : event.date).toUpperCase(),
      });
      currentDate = event.date;
    }
    blocks.push({ kind: "event", event });
  }

  return {
    blocks,
    headingHeight,
    rowHeight,
    headingFontSize,
    titleFontSize,
    detailsFontSize,
    includeThumbnails,
  };
}

const thumbnailCache = new Map<string, Promise<string | null>>();

function loadThumbnail(imageUrl: string | null | undefined): Promise<string | null> {
  if (!imageUrl || !/^https?:\/\//i.test(imageUrl)) return Promise.resolve(null);
  const cached = thumbnailCache.get(imageUrl);
  if (cached) return cached;
  const pending = loadThumbnailUncached(imageUrl);
  if (thumbnailCache.size > 64) thumbnailCache.clear();
  thumbnailCache.set(imageUrl, pending);
  return pending;
}

async function loadThumbnailUncached(imageUrl: string): Promise<string | null> {
  try {
    const response = await fetch(imageUrl, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) return null;
    const declaredSize = Number(response.headers.get("content-length") || 0);
    if (declaredSize > THUMB_MAX_BYTES) return null;
    const source = Buffer.from(await response.arrayBuffer());
    if (source.length > THUMB_MAX_BYTES) return null;
    const thumb = await sharp(source)
      .resize(THUMB_SIZE * 2, THUMB_SIZE * 2, { fit: "cover", position: "attention" })
      .jpeg({ quality: 78 })
      .toBuffer();
    return `data:image/jpeg;base64,${thumb.toString("base64")}`;
  } catch (error) {
    console.warn("[Instagram Story Cron] Thumbnail skipped:", imageUrl, error instanceof Error ? error.message : error);
    return null;
  }
}

// Rendered with next/og (satori + bundled font) because serverless runtimes
// have no system fonts, so SVG <text> rasterized by sharp/librsvg is blank.
async function renderStoryJpeg(
  events: StoryEvent[],
  start: Date,
  end: Date,
): Promise<Buffer> {
  const layout = layoutStoryBlocks(events);
  const { blocks } = layout;
  const thumbnails = new Map<number, string | null>();
  await Promise.all(
    blocks.map(async (block) => {
      if (block.kind === "event" && layout.includeThumbnails) {
        thumbnails.set(block.event.id, await loadThumbnail(block.event.imageUrl));
      }
    }),
  );

  const shortDate = new Intl.DateTimeFormat("it-IT", {
    day: "2-digit",
    month: "2-digit",
  });
  const rangeText = `${shortDate.format(start)} → ${shortDate.format(end)}`;

  const h = createElement;
  const text = (content: string, style: Record<string, unknown>) =>
    h("div", { style: { display: "flex", whiteSpace: "nowrap", overflow: "hidden", ...style } }, content);

  const renderEventRow = (event: StoryEvent) => {
    const thumb = thumbnails.get(event.id);
    const details = [event.time?.trim(), event.location?.trim()].filter(Boolean).join(" • ");
    return h(
      "div",
      {
        key: `event-${event.id}`,
        style: {
          display: "flex",
          alignItems: "center",
          height: layout.rowHeight,
          gap: layout.includeThumbnails ? 24 : 0,
        },
      },
      layout.includeThumbnails
        ? thumb
          ? h("img", {
              src: thumb,
              width: THUMB_SIZE,
              height: THUMB_SIZE,
              style: { width: THUMB_SIZE, height: THUMB_SIZE, borderRadius: 14, objectFit: "cover" },
            })
          : h(
              "div",
              {
                style: {
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: THUMB_SIZE,
                  height: THUMB_SIZE,
                  borderRadius: 14,
                  background: "rgba(255,255,255,0.12)",
                  color: "#FDE68A",
                  fontSize: 40,
                },
              },
              (event.title.trim()[0] || "•").toUpperCase(),
            )
        : null,
      h(
        "div",
        {
          style: {
            display: "flex",
            flexDirection: "column",
            flex: 1,
            minWidth: 0,
            gap: layout.detailsFontSize > 0 ? 2 : 0,
          },
        },
        text(truncateText(event.title.replace(/\s+/g, " ").trim(), 50), {
          fontSize: layout.titleFontSize,
          color: "#FFFFFF",
        }),
        details && layout.detailsFontSize > 0
          ? text(truncateText(details.replace(/\s+/g, " "), 62), {
              fontSize: layout.detailsFontSize,
              color: "#CBD5E1",
            })
          : null,
      ),
    );
  };

  const element = h(
    "div",
    {
      style: {
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        position: "relative",
        background: "linear-gradient(135deg, #111827 0%, #1F2937 50%, #312E81 100%)",
        color: "#FFFFFF",
        fontFamily: "sans-serif",
      },
    },
    h("div", {
      style: {
        position: "absolute",
        left: 40,
        top: 40,
        width: STORY_WIDTH - 80,
        height: STORY_HEIGHT - 80,
        border: "2px solid rgba(255,255,255,0.25)",
        borderRadius: 28,
      },
    }),
    h(
      "div",
      {
        style: {
          display: "flex",
          flexDirection: "column",
          paddingLeft: 72,
          paddingRight: 72,
          paddingTop: 70,
        },
      },
      text("EVENTI SETTIMANA", { fontSize: 64, height: 78 }),
      text(rangeText, { fontSize: 44, color: "#93C5FD", height: 56 }),
      text("Dal giovedì al mercoledì successivo", { fontSize: 26, color: "#E5E7EB", height: 40 }),
    ),
    h(
      "div",
      {
        style: {
          display: "flex",
          flexDirection: "column",
          position: "absolute",
          left: 72,
          right: 72,
          top: LIST_TOP,
        },
      },
      ...blocks.map((block, index) =>
        block.kind === "heading"
          ? text(block.text, {
              key: `heading-${index}`,
              height: layout.headingHeight,
              alignItems: "flex-end",
              paddingBottom: layout.includeThumbnails ? 8 : 3,
              fontSize: layout.headingFontSize,
              color: "#FDE68A",
            })
          : renderEventRow(block.event),
      ),
    ),
    text("EventScanner • Schio e Alto Vicentino", {
      position: "absolute",
      left: 72,
      top: 1806,
      fontSize: 26,
      color: "#D1D5DB",
    }),
  );

  const png = await new ImageResponse(element, {
    width: STORY_WIDTH,
    height: STORY_HEIGHT,
  }).arrayBuffer();

  return sharp(Buffer.from(png)).jpeg({ quality: 90 }).toBuffer();
}

const FEED_WIDTH = 1080;
const FEED_HEIGHT = 1350; // 4:5, the tallest portrait ratio the Instagram feed accepts.

/** Creative cover for the feed post (also reused for the Facebook post). */
async function renderFeedJpeg(
  events: StoryEvent[],
  start: Date,
  end: Date,
): Promise<Buffer> {
  const shortDate = new Intl.DateTimeFormat("it-IT", { day: "2-digit", month: "2-digit" });
  const rangeText = `${shortDate.format(start)} → ${shortDate.format(end)}`;
  const withImages = events.filter((event) => event.imageUrl).slice(0, 4);
  const thumbnails = await Promise.all(withImages.map((event) => loadThumbnail(event.imageUrl)));
  const covers = thumbnails.filter((thumb): thumb is string => Boolean(thumb));
  const highlights = events.slice(0, 6);

  const h = createElement;
  const text = (content: string, style: Record<string, unknown>) =>
    h("div", { style: { display: "flex", whiteSpace: "nowrap", overflow: "hidden", ...style } }, content);

  const element = h(
    "div",
    {
      style: {
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        position: "relative",
        background: "linear-gradient(135deg, #111827 0%, #1F2937 50%, #7C2D12 100%)",
        color: "#FFFFFF",
        fontFamily: "sans-serif",
        paddingLeft: 72,
        paddingRight: 72,
        paddingTop: 84,
      },
    },
    text("EVENTI", { fontSize: 92, height: 104, fontWeight: 800 }),
    text("SETTIMANA", { fontSize: 92, height: 104, fontWeight: 800, color: "#FDE68A" }),
    text(rangeText, { fontSize: 52, height: 68, color: "#93C5FD", marginTop: 12 }),
    text(`${events.length} eventi a Schio e Alto Vicentino`, {
      fontSize: 32, height: 44, color: "#E5E7EB", marginTop: 8,
    }),
    covers.length
      ? h(
          "div",
          { style: { display: "flex", gap: 20, marginTop: 44 } },
          ...covers.map((thumb, index) =>
            h("img", {
              key: `cover-${index}`,
              src: thumb,
              width: 214,
              height: 268,
              style: { width: 214, height: 268, borderRadius: 18, objectFit: "cover" },
            }),
          ),
        )
      : null,
    h(
      "div",
      { style: { display: "flex", flexDirection: "column", marginTop: 44, gap: 10 } },
      ...highlights.map((event) =>
        text(`• ${truncateText(event.title.replace(/\s+/g, " ").trim(), 46)}`, {
          key: `highlight-${event.id}`,
          fontSize: 30,
          height: 38,
          color: "#FFFFFF",
        }),
      ),
    ),
    text("Tutti gli eventi nella descrizione", {
      position: "absolute", left: 72, top: 1210, fontSize: 30, color: "#FDE68A",
    }),
    text("EventScanner • Schio e Alto Vicentino", {
      position: "absolute", left: 72, top: 1264, fontSize: 26, color: "#D1D5DB",
    }),
  );

  const png = await new ImageResponse(element, {
    width: FEED_WIDTH,
    height: FEED_HEIGHT,
  }).arrayBuffer();
  return sharp(Buffer.from(png)).jpeg({ quality: 90 }).toBuffer();
}

async function loadStorySettings(): Promise<{
  record: InstagramStorySettingsRecord | null;
  available: boolean;
}> {
  try {
    const record = await prisma.instagramStorySettings.findUnique({ where: { id: "global" } });
    return { record, available: true };
  } catch (error) {
    // Keep legacy env support only when the table is genuinely not migrated; outages must fail closed.
    const missingTable = Boolean(error && typeof error === "object" &&
      "code" in error && (error as { code?: unknown }).code === "P2021") ||
      /relation ["']?InstagramStorySettings["']? does not exist/i.test(String(error));
    if (missingTable) return { record: null, available: false };
    throw new Error("instagram_story_settings_unavailable");
  }
}

function resolveLegacyCredentials(record: InstagramStorySettingsRecord | null): InstagramCredentials | null {
  const igUserId = record?.igUserId || process.env.INSTAGRAM_IG_USER_ID || "";
  const accessToken = record?.accessTokenEncrypted
    ? decryptInstagramToken(record.accessTokenEncrypted)
    : process.env.INSTAGRAM_ACCESS_TOKEN_SECRET_KEY || "";
  if (!igUserId || !accessToken) return null;
  return {
    igUserId,
    accessToken,
    graphApiVersion:
      record?.graphApiVersion || process.env.INSTAGRAM_GRAPH_API_VERSION || DEFAULT_GRAPH_API_VERSION,
    facebookPageId: null,
    facebookPageName: null,
    pagesManagePostsGranted: null,
  };
}

async function resolvePublishCredentials(record: InstagramStorySettingsRecord | null): Promise<InstagramCredentials | null> {
  if (record?.selectedInstagramScanUserId != null || record?.selectedInstagramScanIgUserId != null) {
    const selectedUserId = record.selectedInstagramScanUserId;
    const selectedIgUserId = record.selectedInstagramScanIgUserId;
    if (typeof selectedUserId !== "number" || !Number.isInteger(selectedUserId) || selectedUserId < 1 ||
      typeof selectedIgUserId !== "string" || !/^\d{5,30}$/.test(selectedIgUserId)) {
      throw new Error("instagram_selected_connection_unavailable");
    }
    const connection = await prisma.instagramScanConnection.findUnique({
      where: { userId: selectedUserId },
      select: {
        igUserId: true, encryptedToken: true, status: true, tokenExpiresAt: true, instagramContentPublishGranted: true,
        facebookPageId: true, facebookPageName: true, pagesManagePostsGranted: true,
        user: { select: { role: true, type: true } },
      },
    });
    if (connection?.user?.role !== "admin" && connection?.user?.type !== "admin") {
      throw new Error("instagram_selected_connection_unavailable");
    }
    if (connection.status === "expired" || (connection.tokenExpiresAt && connection.tokenExpiresAt <= new Date())) {
      throw new Error("instagram_token_expired");
    }
    if (connection.status !== "active" || !connection.encryptedToken) {
      throw new Error("instagram_selected_connection_unavailable");
    }
    if (connection.igUserId !== selectedIgUserId) throw new Error("instagram_selected_connection_unavailable");
    if (!connection.instagramContentPublishGranted) throw new Error("instagram_permission_denied");
    let accessToken: string;
    try { accessToken = decryptScanToken(connection.encryptedToken); }
    catch { throw new Error("instagram_selected_connection_unavailable"); }
    try { await verifyInstagramPublishingAccount(accessToken, connection.igUserId); }
    catch (error) {
      if (error instanceof InstagramScanError) throw new Error(error.code);
      throw new Error("instagram_unavailable");
    }
    return {
      igUserId: connection.igUserId,
      accessToken,
      graphApiVersion: record?.graphApiVersion || process.env.INSTAGRAM_GRAPH_API_VERSION || DEFAULT_GRAPH_API_VERSION,
      facebookPageId: connection.facebookPageId,
      facebookPageName: connection.facebookPageName,
      pagesManagePostsGranted: connection.pagesManagePostsGranted,
    };
  }
  return resolveLegacyCredentials(record);
}

function safePublishMessage(code: string): string {
  switch (code) {
    case "instagram_selected_connection_unavailable":
      return "Connessione Instagram selezionata non più disponibile. Ricollega il tuo account o scegli esplicitamente le credenziali manuali.";
    case "instagram_permission_denied":
      return "Permesso Instagram mancante o revocato. Autorizza nuovamente instagram_content_publish.";
    case "instagram_token_expired":
      return "La connessione Instagram è scaduta o revocata. Ricollega l'account.";
    case "instagram_unavailable":
      return "Instagram non è raggiungibile. Riprova più tardi.";
    case "facebook_permission_denied":
      return "Permesso Facebook mancante o revocato. Autorizza nuovamente pages_manage_posts.";
    case "facebook_page_unavailable":
      return "Pagina Facebook collegata all'account Instagram non trovata. Ricollega l'account selezionando la Pagina.";
    case "instagram_credentials_missing":
      return "Credenziali Instagram mancanti: seleziona un account autorizzato o configura le credenziali manuali.";
    default:
      return "Pubblicazione Instagram non riuscita. Verifica la connessione e i permessi.";
  }
}

async function updateStorySettings(data: Record<string, unknown>) {
  try {
    await prisma.instagramStorySettings.update({ where: { id: "global" }, data });
  } catch (error) {
    console.warn("[Instagram Story Cron] Unable to persist run state");
  }
}

/** Atomically claims a scheduled slot so concurrent cron invocations run it once. */
async function claimStorySlot(slot: string, now: Date, autoPublish: boolean): Promise<boolean> {
  await prisma.instagramStorySettings.upsert({
    where: { id: "global" },
    create: { id: "global", autoPublish },
    update: {},
  });
  const claimed = await prisma.instagramStorySettings.updateMany({
    where: { id: "global", OR: [{ lastRunSlot: null }, { lastRunSlot: { not: slot } }] },
    data: { lastRunSlot: slot, lastRunAt: now },
  });
  return claimed.count === 1;
}

async function graphRequest(path: string, token: string, body?: URLSearchParams): Promise<any> {
  const url = new URL(`https://graph.facebook.com/${path}`);
  const response = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
    },
    ...(body ? { body } : {}),
    signal: AbortSignal.timeout(10_000),
    redirect: "error",
    cache: "no-store",
  });
  const data: any = await response.json().catch(() => ({}));
  if (!response.ok || data?.error) {
    const graphCode = Number(data?.error?.code);
    throw new Error(graphCode === 190 || response.status === 401 ? "instagram_token_expired" :
      graphCode === 10 || response.status === 403 ? "instagram_permission_denied" : "instagram_unavailable");
  }
  return data;
}

async function publishInstagramContainer(
  params: URLSearchParams,
  igUserId: string,
  token: string,
  graphApiVersion: string,
): Promise<InstagramPublishResult> {
  const graphBase = `${graphApiVersion}/${igUserId}`;
  const createData = await graphRequest(`${graphBase}/media`, token, params);
  if (!createData?.id) {
    throw new Error("instagram_unavailable");
  }
  const containerId = createData.id as string;

  // Image containers are usually ready immediately; wait briefly if not.
  for (let attempt = 0; attempt < 10; attempt++) {
    const status = await graphRequest(`${graphApiVersion}/${containerId}?fields=status_code`, token);
    if (status?.status_code === "FINISHED" || !status?.status_code) break;
    if (status.status_code === "ERROR" || status.status_code === "EXPIRED") {
      throw new Error("instagram_unavailable");
    }
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }

  const publishData = await graphRequest(`${graphBase}/media_publish`, token, new URLSearchParams({
      creation_id: containerId,
    }));
  if (!publishData?.id) {
    throw new Error("instagram_unavailable");
  }

  return {
    containerId,
    mediaId: publishData.id as string,
  };
}

async function publishFacebookPagePost(
  imageUrl: string,
  caption: string,
  facebookPageId: string,
  pageAccessToken: string,
  graphApiVersion: string,
): Promise<string> {
  const data = await graphRequest(
    `${graphApiVersion}/${facebookPageId}/photos`,
    pageAccessToken,
    new URLSearchParams({ url: imageUrl, caption, published: "true" }),
  );
  const postId = data?.post_id || data?.id;
  if (!postId) throw new Error("instagram_unavailable");
  return postId as string;
}

function channelErrorCode(error: unknown): string {
  return error instanceof Error && /^(instagram|facebook)_[a-z_]+$/.test(error.message)
    ? error.message : "instagram_unavailable";
}

export async function GET(request: NextRequest) {
  const cronSecrets = [process.env.CRON_SECRET_KEY].filter(Boolean);
  if (!cronSecrets.length) {
    return NextResponse.json({ error: "cron_secret_not_configured" }, { status: 503 });
  }

  const authHeader = request.headers.get("authorization");
  if (!cronSecrets.some((secret) => authHeader === `Bearer ${secret}`)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const params = request.nextUrl?.searchParams;
  const force = params?.get("force") === "1";
  const publishParam = params?.get("publish");
  const channelsParam = params?.get("channels");
  const selectedChannels = new Set<PublishChannel>(
    channelsParam
      ? channelsParam.split(",").map((value) => value.trim()).filter(Boolean) as PublishChannel[]
      : PUBLISH_CHANNELS,
  );
  if (
    selectedChannels.size === 0 ||
    [...selectedChannels].some((channel) => !PUBLISH_CHANNELS.includes(channel))
  ) {
    return NextResponse.json({ error: "invalid_channels" }, { status: 400 });
  }

  try {
    const now = new Date();
    const { record, available } = await loadStorySettings();
    const envAutoPublish = process.env.INSTAGRAM_AUTO_PUBLISH_STORY === "true";
    const autoPublish = record ? record.autoPublish : envAutoPublish;
    const schedule = record ?? DEFAULT_INSTAGRAM_STORY_SCHEDULE;

    let slot: string | null = null;
    if (!force) {
      slot = getDueStorySlot(now, schedule, record?.lastRunSlot ?? null);
      const due = slot !== null && (available ? await claimStorySlot(slot, now, autoPublish) : true);
      if (!due) {
        return NextResponse.json({
          status: "skipped",
          reason: "not_scheduled",
          schedule: {
            publishDays: schedule.publishDays,
            timeZone: INSTAGRAM_STORY_TIMEZONE,
          },
        });
      }
    }

    const shouldPublishToInstagram =
      publishParam === "1" ? true : publishParam === "0" ? false : autoPublish;
    let credentials: InstagramCredentials | null = null;
    if (shouldPublishToInstagram) {
      try {
        credentials = await resolvePublishCredentials(record);
        if (!credentials) throw new Error("instagram_credentials_missing");
      } catch (error) {
        const code = channelErrorCode(error);
        if (available) await updateStorySettings({ lastError: code });
        throw new Error(code);
      }
    }

    const { start, end } = getStoryWindowFromDate(now);

    const allEvents: StoryEvent[] = await prisma.event.findMany({
      where: { isPublished: true },
      select: {
        id: true,
        title: true,
        date: true,
        time: true,
        location: true,
        category: true,
        organizer: true,
        imageUrl: true,
      },
    });

    const eventsInRange = allEvents
      .map(
        (event: StoryEvent): StoryEventWithDate => ({
          ...event,
          parsedDate: parseEventDate(event.date),
        }),
      )
      .filter(
        (
          event: StoryEventWithDate,
        ): event is StoryEventWithDate & { parsedDate: Date } => {
          if (!event.parsedDate) return false;
          return (
            event.parsedDate.getTime() >= start.getTime() &&
            event.parsedDate.getTime() <= end.getTime()
          );
        },
      )
      .sort((a, b) => {
        const dateDiff = a.parsedDate.getTime() - b.parsedDate.getTime();
        if (dateDiff !== 0) return dateDiff;
        return (a.time || "").localeCompare(b.time || "", "it-IT");
      })
      .map(
        (event: StoryEventWithDate & { parsedDate: Date }): StoryEvent => ({
          id: event.id,
          title: event.title,
          date: event.date,
          isoDate: toIsoDate(event.parsedDate),
          time: event.time,
          location: event.location,
          category: event.category,
          organizer: event.organizer,
          imageUrl: event.imageUrl,
        }),
      );

    const safeEvents = eventsInRange.length
      ? eventsInRange
      : [
          {
            id: -1,
            title: "Nessun evento in calendario",
            date: toIsoDate(start),
            isoDate: toIsoDate(start),
            time: "",
            location: "Torna presto per i prossimi aggiornamenti",
          },
        ];

    // Sequential renders: two concurrent next/og renders contend for the
    // same font/layout resources and can stall in serverless runtimes.
    const jpgBuffer = await renderStoryJpeg(safeEvents, start, end);
    const feedJpgBuffer = await renderFeedJpeg(safeEvents, start, end);
    const caption = buildWeeklyEventsCaption(
      eventsInRange.map((event) => ({
        title: event.title,
        date: event.isoDate || toIsoDate(start),
        time: event.time,
        location: event.location,
        category: event.category,
        organizer: event.organizer,
      })),
    );

    const bucket = process.env.STORY_BUCKET || "events";
    const latestPath = "stories/weekly-events-latest.jpg";
    const archivePath = `stories/archive/weekly-events-${toIsoDate(start)}_to_${toIsoDate(end)}.jpg`;
    const feedLatestPath = "social/weekly-events-feed-latest.jpg";
    const feedArchivePath = `social/archive/weekly-events-feed-${toIsoDate(start)}_to_${toIsoDate(end)}.jpg`;

    const upload = (path: string, body: Buffer) =>
      getSupabaseClient().storage.from(bucket).upload(path, body, {
        contentType: "image/jpeg",
        upsert: true,
      });
    const publicUrl = (path: string) =>
      getSupabaseClient().storage.from(bucket).getPublicUrl(path).data.publicUrl;

    const latestUpload = await upload(latestPath, jpgBuffer);
    if (latestUpload.error) {
      throw latestUpload.error;
    }
    const [archiveUpload, feedLatestUpload, feedArchiveUpload] = await Promise.all([
      upload(archivePath, jpgBuffer),
      upload(feedLatestPath, feedJpgBuffer),
      upload(feedArchivePath, feedJpgBuffer),
    ]);
    for (const result of [archiveUpload, feedLatestUpload, feedArchiveUpload]) {
      if (result.error) {
        console.warn("[Instagram Story Cron] Archive upload warning:", result.error.message);
      }
    }

    const latestPublic = publicUrl(latestPath);
    const archivePublic = publicUrl(archivePath);
    const feedLatestPublic = publicUrl(feedLatestPath);
    const feedArchivePublic = publicUrl(feedArchivePath);
    // Publish the immutable archive copies so Meta never fetches a cached "latest".
    const storyImageUrl = archiveUpload.error ? latestPublic : archivePublic;
    const feedImageUrl = feedArchiveUpload.error ? feedLatestPublic : feedArchivePublic;

    const skippedReason =
      "Pubblicazione automatica disattivata (attivala nel tab Instagram del profilo)";
    let instagramPost: ChannelResult = { published: false, skipped: true, reason: skippedReason };
    let facebookPost: ChannelResult = { published: false, skipped: true, reason: skippedReason };
    let instagramStory: ChannelResult = { published: false, skipped: true, reason: skippedReason };

    if (shouldPublishToInstagram) {
      if (!credentials) {
        throw new Error("instagram_credentials_missing");
      }

      // Idempotency: one publication key per weekly range. Channels already
      // published for this range are skipped on retry, so a partial failure
      // never duplicates the channels that succeeded.
      const publicationKey = `${toIsoDate(start)}_${toIsoDate(end)}`;
      const prior = available && record?.lastPublicationKey === publicationKey ? record : null;
      const state = {
        lastPublicationKey: publicationKey,
        lastInstagramPostId: prior?.lastInstagramPostId ?? null,
        lastFacebookPostId: prior?.lastFacebookPostId ?? null,
        lastInstagramStoryId: prior?.lastInstagramStoryId ?? null,
      };
      const persistState = async () => {
        if (available) await updateStorySettings({ ...state });
      };

      // Publishing must use the Facebook Page token linked to the Instagram
      // account; the stored long-lived user token only mints it. If the Page
      // cannot be resolved, Instagram channels fall back to the user token
      // and only the Facebook channel fails.
      let pageAccessToken: string | null = null;
      let facebookPageId = credentials.facebookPageId;
      let pageError: string | null = null;
      try {
        const page = await resolveFacebookPageAccessToken(credentials.accessToken, credentials.igUserId);
        pageAccessToken = page.pageAccessToken;
        facebookPageId = page.facebookPageId;
      } catch (error) {
        pageError = error instanceof InstagramScanError ? error.code : "facebook_page_unavailable";
        if (pageError === "instagram_token_expired") throw new Error(pageError);
      }
      const instagramToken = pageAccessToken || credentials.accessToken;

      const runChannel = async (
        existingId: string | null,
        publish: () => Promise<ChannelResult>,
        save: (result: ChannelResult) => void,
      ): Promise<ChannelResult> => {
        if (existingId) {
          return { published: true, mediaId: existingId, postId: existingId, skipped: true, reason: "already_published" };
        }
        try {
          const result = await publish();
          save(result);
          await persistState();
          return result;
        } catch (error) {
          const code = channelErrorCode(error);
          return { published: false, error: code, reason: safePublishMessage(code) };
        }
      };

      instagramPost = selectedChannels.has("post") ? await runChannel(
        state.lastInstagramPostId,
        async () => {
          const result = await publishInstagramContainer(
            new URLSearchParams({ image_url: feedImageUrl, caption }),
            credentials.igUserId,
            instagramToken,
            credentials.graphApiVersion,
          );
          return { published: true, mediaId: result.mediaId, containerId: result.containerId };
        },
        (result) => { state.lastInstagramPostId = result.mediaId ?? null; },
      ) : { published: false, skipped: true, reason: "not_selected" };

      facebookPost = selectedChannels.has("facebook") ? await runChannel(
        state.lastFacebookPostId,
        async () => {
          if (credentials.pagesManagePostsGranted === false) {
            throw new Error("facebook_permission_denied");
          }
          if (credentials.pagesManagePostsGranted === null &&
            !(await hasFacebookPublishPermission(credentials.accessToken))) {
            throw new Error("facebook_permission_denied");
          }
          if (!pageAccessToken || !facebookPageId) {
            throw new Error(pageError || "facebook_page_unavailable");
          }
          const postId = await publishFacebookPagePost(
            feedImageUrl, caption, facebookPageId, pageAccessToken, credentials.graphApiVersion,
          );
          return { published: true, postId, mediaId: postId };
        },
        (result) => { state.lastFacebookPostId = result.postId ?? null; },
      ) : { published: false, skipped: true, reason: "not_selected" };

      instagramStory = selectedChannels.has("story") ? await runChannel(
        state.lastInstagramStoryId,
        async () => {
          const result = await publishInstagramContainer(
            new URLSearchParams({ image_url: storyImageUrl, media_type: "STORIES" }),
            credentials.igUserId,
            instagramToken,
            credentials.graphApiVersion,
          );
          return { published: true, mediaId: result.mediaId, containerId: result.containerId };
        },
        (result) => { state.lastInstagramStoryId = result.mediaId ?? null; },
      ) : { published: false, skipped: true, reason: "not_selected" };

      const failures = [instagramPost, facebookPost, instagramStory].filter((channel) => channel.error);
      if (available) {
        await updateStorySettings({
          ...state,
          lastMediaId: state.lastInstagramStoryId,
          lastError: failures[0]?.error ?? null,
        });
      }
      if (failures.length) {
        return NextResponse.json(
          {
            status: "partial-error",
            error: "Failed to publish weekly social post",
            details: failures.map((channel) => channel.reason).join(" "),
            generatedAt: now.toISOString(),
            trigger: force ? "manual" : "schedule",
            range: { from: toIsoDate(start), to: toIsoDate(end) },
            totalEvents: eventsInRange.length,
            latestImageUrl: latestPublic,
            archiveImageUrl: archivePublic,
            feedImageUrl: feedLatestPublic,
            feedArchiveImageUrl: feedArchivePublic,
            caption,
            channels: [...selectedChannels],
            instagramPost,
            facebookPost,
            instagramStory,
          },
          { status: 500 },
        );
      }
    }

    return NextResponse.json({
      status: "success",
      generatedAt: now.toISOString(),
      trigger: force ? "manual" : "schedule",
      range: {
        from: toIsoDate(start),
        to: toIsoDate(end),
      },
      totalEvents: eventsInRange.length,
      latestImageUrl: latestPublic,
      archiveImageUrl: archivePublic,
      feedImageUrl: feedLatestPublic,
      feedArchiveImageUrl: feedArchivePublic,
      caption,
      channels: [...selectedChannels],
      instagramPost,
      facebookPost,
      instagramStory,
    });
  } catch (error) {
    const code = channelErrorCode(error);
    console.error("[Instagram Story Cron] Story generation failed:", code);
    return NextResponse.json(
      {
        error: "Failed to generate weekly Instagram story image",
        details: safePublishMessage(code),
      },
      { status: 500 },
    );
  }
}
