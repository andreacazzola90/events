import 'server-only';
import { randomUUID } from 'node:crypto';
import type { EventCreationJob, Prisma } from '@prisma/client';
import sharp from 'sharp';
import { prisma } from '../app/lib/prisma';
import { ImageScanError, scanPosterImage } from '../app/api/process-image/scan';
import { processCalendarDeliveries } from '../app/lib/google-calendar';
import { getSupabaseClient } from '../app/lib/supabase';
import { verifyPosterCover } from './verify-poster-cover';
import { createEventWithSeries } from './event-series-create';
import { findDuplicateEvent, lockEventDates } from './event-duplicates';
import { generateUniqueSlug } from './slug-utils';
import { extractEventSections } from './poster-sections';
import { normalizeCategory, normalizePrice, toIsoDate } from './event-utils';
import { getEventStartTime } from './event-display';
import { geocodeLocation } from './geocoding';
import { invalidatePublicEvents } from './public-event-cache';
import { JOB_HISTORY_TTL_MS, JOB_LEASE_MS, MAX_JOB_ATTEMPTS, MAX_JOB_IMAGE_PIXELS, MAX_JOB_PROCESSING_SIDE, jobHash, retryJobAt } from './event-creation-job-policy';
import { savePosterFingerprint } from './poster-fingerprint';
import type { EventData } from '../app/types/event';
import { parseEventSeoFields } from './event-seo-fields';
import { deduplicateReviewDraftCandidates, saveReviewDrafts, type SavedReviewDraft } from './event-review-drafts';
import { creationNotificationContent, creationNotificationHref, creationNotificationSourceKey, type NotificationJobStatus } from './notification-policy';

type JobEvent = { index: number; title: string; status: 'published' | 'duplicate' | 'review'; eventId?: number; slug?: string; seriesSlug?: string };
export type JobOutcome = { reason?: string; events: JobEvent[]; reviewTitles?: string[] };
type Claim = EventCreationJob & { leaseToken: string };
const activeStatuses = ['queued', 'processing'];

function eligible(now: Date): Prisma.EventCreationJobWhereInput {
  return {
    inputExpiresAt: { gt: now }, input: { not: null }, attempts: { lt: MAX_JOB_ATTEMPTS },
    OR: [
      { status: 'queued', nextAttemptAt: { lte: now } },
      { status: 'processing', leaseUntil: { lte: now } },
    ],
  };
}

async function claim(id?: string): Promise<Claim | null> {
  const now = new Date();
  const where = eligible(now);
  const key = id ?? (await prisma.eventCreationJob.findFirst({
    where, orderBy: { createdAt: 'asc' }, select: { id: true },
  }))?.id;
  if (!key) return null;
  const leaseToken = randomUUID();
  const [job] = await prisma.eventCreationJob.updateManyAndReturn({
    where: { ...where, id: key },
    data: { status: 'processing', attempts: { increment: 1 }, leaseToken, leaseUntil: new Date(+now + JOB_LEASE_MS) },
  });
  return job ? { ...job, leaseToken } : null;
}

function lease(job: Claim): Prisma.EventCreationJobWhereInput {
  return { id: job.id, status: 'processing', leaseToken: job.leaseToken, leaseUntil: { gt: new Date() }, inputExpiresAt: { gt: new Date() } };
}

function creationNotification(job: Pick<EventCreationJob, 'id' | 'ownerId'>, status: NotificationJobStatus, outcome: JobOutcome) {
  if (job.ownerId === null) return null;
  const firstPublished = outcome.events.find(event => event.status === 'published' && event.slug);
  const firstReviewDraft = outcome.events.find(event => event.status === 'review' && event.slug);
  const reviewTitles = outcome.reviewTitles ?? [];
  const notificationStatus = status === 'published' && reviewTitles.length > 0 ? 'review' : status;
  const href = creationNotificationHref(firstPublished?.slug ?? null, firstReviewDraft?.slug ?? null);
  const content = creationNotificationContent(
    notificationStatus,
    outcome.events.filter(event => event.status === 'published').length,
    href,
    reviewTitles,
    outcome.reason,
    outcome.events.filter(event => event.status === 'published').map(event => event.title),
  );
  return {
    id: randomUUID(),
    userId: job.ownerId,
    category: 'creation',
    ...content,
    sourceKey: creationNotificationSourceKey(job.id, notificationStatus),
  };
}

function replaceReviewResultsWithDrafts(results: JobEvent[], drafts: SavedReviewDraft[]): JobEvent[] {
  const draftsByIndex = new Map(drafts.map(draft => [draft.index, {
    ...draft,
    slug: generateUniqueSlug(draft.title, draft.eventId),
  }]));
  return results
    .map(result => draftsByIndex.get(result.index) ?? result)
    .sort((left, right) => left.index - right.index);
}

async function saveNonDuplicateReviewDrafts(
  tx: Prisma.TransactionClient,
  job: Pick<EventCreationJob, 'ownerId'>,
  candidates: readonly (EventData & { index: number })[],
  results: JobEvent[],
): Promise<SavedReviewDraft[]> {
  if (job.ownerId === null) return [];

  const drafts: SavedReviewDraft[] = [];
  const { unique, duplicates } = deduplicateReviewDraftCandidates(candidates);
  for (const candidate of duplicates) {
    const result = results.find(item => item.index === candidate.index && item.status === 'review');
    if (result) result.status = 'duplicate';
  }
  for (const candidate of unique) {
    if (await findDuplicateEvent(candidate, tx)) {
      const result = results.find(item => item.index === candidate.index && item.status === 'review');
      if (result) result.status = 'duplicate';
      continue;
    }
    drafts.push(...await saveReviewDrafts(tx, job.ownerId, [candidate]));
  }
  return drafts;
}

async function finish(
  client: Pick<Prisma.TransactionClient, 'eventCreationJob' | 'notification'>,
  job: Claim,
  status: NotificationJobStatus,
  outcome: JobOutcome,
) {
  const updated = await client.eventCreationJob.updateMany({
    where: lease(job),
    data: {
      status, outcome, leaseToken: null, leaseUntil: null, cachePending: status === 'published',
      input: null,
    },
  });
  if (!updated.count) throw new Error('lease-expired');
  const notification = creationNotification(job, status, outcome);
  if (notification) await client.notification.create({ data: notification });
}

async function refreshPublished(id?: string) {
  const jobs = await prisma.eventCreationJob.findMany({
    where: { cachePending: true, ...(id ? { id } : {}) },
    select: { id: true, outcome: true }, take: 100,
  });
  for (const job of jobs) {
    const outcome = job.outcome as JobOutcome | null;
    const published = outcome?.events.filter(event => event.status === 'published' && event.slug) ?? [];
    const refreshed = published.map(({ slug, seriesSlug }) => invalidatePublicEvents({ slug, seriesSlug }));
    if (refreshed.length > 0 && refreshed.every(Boolean)) {
      await prisma.eventCreationJob.updateMany({ where: { id: job.id, cachePending: true }, data: { cachePending: false } });
    }
  }
}

function isRealDate(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === date;
}

async function processJob(job: Claim, signal: AbortSignal) {
  if (job.mimeType === 'text/uri-list') {
    await processLinkJob(job, signal);
    return;
  }
  const original = Buffer.from(job.input!);
  const metadata = await sharp(original, { limitInputPixels: MAX_JOB_IMAGE_PIXELS }).metadata();
  let input = new File([new Uint8Array(original)], 'locandina', { type: job.mimeType });
  if (Math.max(metadata.width ?? 0, metadata.height ?? 0) > MAX_JOB_PROCESSING_SIDE) {
    const image = sharp(original, { limitInputPixels: MAX_JOB_IMAGE_PIXELS }).rotate()
      .resize({ width: MAX_JOB_PROCESSING_SIDE, height: MAX_JOB_PROCESSING_SIDE, fit: 'inside', withoutEnlargement: true });
    const isJpeg = job.mimeType === 'image/jpeg';
    const resized = await (isJpeg ? image.jpeg({ quality: 95 }) : image.png()).toBuffer();
    input = new File([new Uint8Array(resized)], 'locandina', { type: isJpeg ? 'image/jpeg' : 'image/png' });
  }
  const fingerprint = jobHash(job.input!);
  const { crop } = await verifyPosterCover(input, job.ownerId ?? undefined, signal);
  const cropNeedsReview = !crop;
  signal.throwIfAborted();
  const poster = await sharp(crop ?? Buffer.from(await input.arrayBuffer())).rotate().jpeg({ quality: 90 }).toBuffer();
  const { events: candidates } = await scanPosterImage(new File([new Uint8Array(poster)], 'locandina.jpg', { type: 'image/jpeg' }), signal, true);
  const identities = new Set<string>();
  const results: JobEvent[] = [];
  const reviewTitles = new Set<string>();
  let reviewReason: string | undefined = cropNeedsReview ? 'cover-failed' : undefined;
  const events = candidates.map((event, index) => ({
    ...event,
    index,
    title: event.title?.trim() || 'Evento da verificare',
    time: getEventStartTime(event.time) || '',
    date: toIsoDate(event.date),
    location: event.location.replace(/\s+/g, ' ').trim(),
  })).filter(event => {
    if (!candidates[event.index].title?.trim()) {
      reviewTitles.add(event.title);
      reviewReason ??= 'missing-data';
    }
    const identity = JSON.stringify([event.title, event.date, event.time, event.location].map(value => value.trim().toLowerCase()));
    if (identities.has(identity)) {
      results.push({ index: event.index, title: event.title, status: 'duplicate' });
      reviewTitles.add(event.title);
      return false;
    }
    identities.add(identity);
    return true;
  });
  const reviewCandidates: typeof events = [];
  if (!candidates.length) {
    await prisma.$transaction(tx => finish(tx, job, 'review', { reason: 'no-events', events: [] }));
    return;
  }
  if (!events.length) {
    await prisma.$transaction(tx => finish(tx, job, 'review', {
      reason: 'duplicate',
      events: results.sort((left, right) => left.index - right.index),
      reviewTitles: [...reviewTitles],
    }));
    return;
  }
  reviewReason ??= events.length > 30 ? 'review-requested' : undefined;
  const publishCandidates = events.filter(event => {
    if (isRealDate(event.date)) return true;
    reviewCandidates.push(event);
    results.push({ index: event.index, title: event.title, status: 'review' });
    reviewTitles.add(event.title);
    reviewReason ??= 'missing-data';
    return false;
  });
  const duplicateMatches = await Promise.all(publishCandidates.map(event => findDuplicateEvent({ ...event, posterFingerprint: fingerprint })));
  const uniqueCandidates = publishCandidates.filter((event, index) => {
    if (!duplicateMatches[index]) return true;
    results.push({ index: event.index, title: event.title, status: 'duplicate' });
    reviewTitles.add(event.title);
    reviewReason ??= 'duplicate';
    return false;
  });
  if (!uniqueCandidates.length) {
    await prisma.$transaction(async tx => {
      const drafts = await saveNonDuplicateReviewDrafts(tx, job, reviewCandidates, results);
      await finish(tx, job, 'review', {
        reason: reviewReason ?? 'missing-data',
        events: replaceReviewResultsWithDrafts(results, drafts),
        reviewTitles: [...reviewTitles],
      });
    });
    return;
  }
  const sections = !cropNeedsReview && uniqueCandidates.length > 1
    ? await extractEventSections(poster, uniqueCandidates, AbortSignal.any([signal, AbortSignal.timeout(25_000)])).catch(() => [])
    : [];
  const sectionIndexes = new Set(sections.map(section => section.index));
  uniqueCandidates.forEach((event, index) => {
    if (!cropNeedsReview && uniqueCandidates.length > 1 && !sectionIndexes.has(index)) {
      reviewTitles.add(event.title);
      reviewReason ??= 'cover-failed';
    }
  });
  signal.throwIfAborted();
  const bucket = getSupabaseClient(signal).storage.from('events');
  const urls = new Map<string, string>();
  const covers: string[] = [];
  for (let index = 0; index < uniqueCandidates.length; index++) {
    const image = sections.find(item => item.index === index)?.image ?? poster;
    const jpg = await sharp(image).resize({ width: 1200, height: 1600, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 88 }).toBuffer();
    const digest = jobHash(jpg);
    if (!urls.has(digest)) {
      signal.throwIfAborted();
      const path = `creation/${job.id}-${digest}.jpg`;
      const { error } = await bucket.upload(path, jpg, { contentType: 'image/jpeg', upsert: false });
      if (error && !('statusCode' in error && String(error.statusCode) === '409')) throw new Error('cover-storage-unavailable');
      urls.set(digest, bucket.getPublicUrl(path).data.publicUrl);
    }
    covers.push(urls.get(digest)!);
  }
  const locations = new Map<string, Awaited<ReturnType<typeof geocodeLocation>>>();
  for (const location of new Set(uniqueCandidates.map(event => event.location))) {
    signal.throwIfAborted();
    locations.set(location, await geocodeLocation(location));
  }
  signal.throwIfAborted();
  await prisma.$transaction(async tx => {
    // Exactly one attempt can commit. The lease check and all public writes share the same transaction.
    await lockEventDates(tx, uniqueCandidates.map(event => event.date));
    for (let index = 0; index < uniqueCandidates.length; index++) {
      const { index: eventIndex, title, description, time, location, organizer, category, price, sourceUrl, seriesTitle } = uniqueCandidates[index];
      if (await findDuplicateEvent({ title, date: uniqueCandidates[index].date, time, location, imageUrl: covers[index], sourceUrl, posterFingerprint: fingerprint }, tx)) {
        results.push({ index: eventIndex, title, status: 'duplicate' });
        reviewTitles.add(title);
        reviewReason ??= 'duplicate';
        continue;
      }
      const { event, seriesSlug } = await createEventWithSeries({
        title, description, date: uniqueCandidates[index].date, time, location, organizer, category: category.toLowerCase().trim(),
        price, sourceUrl: sourceUrl || null, rawText: '', imageUrl: covers[index],
        origin: 'user', createdById: job.ownerId, ...locations.get(location),
      }, seriesTitle, tx);
      await savePosterFingerprint(tx, event.id, fingerprint);
      results.push({ index: eventIndex, title: event.title, status: 'published', eventId: event.id, slug: generateUniqueSlug(event.title, event.id), ...(seriesSlug ? { seriesSlug } : {}) });
    }
    signal.throwIfAborted();
    const drafts = await saveNonDuplicateReviewDrafts(tx, job, reviewCandidates, results);
    const sortedResults = replaceReviewResultsWithDrafts(results, drafts);
    if (cropNeedsReview || events.length > 30) {
      sortedResults.filter(event => event.status === 'published').forEach(event => reviewTitles.add(event.title));
    }
    const status = sortedResults.some(event => event.status === 'published') ? 'published' : 'review';
    const reason = reviewReason ?? (status === 'review' ? 'missing-data' : undefined);
    await finish(tx, job, status, {
      ...(reason ? { reason } : {}),
      events: sortedResults,
      reviewTitles: [...reviewTitles],
    });
  }, { timeout: 15_000 });
}

async function processLinkJob(job: Claim, signal: AbortSignal) {
  const { validatePublicScanUrl } = await import('./pdf-url');
  const url = await validatePublicScanUrl(new TextDecoder().decode(job.input!));
  signal.throwIfAborted();
  let candidates: EventData[];
  let needsReview = false;
  if (url.pathname.toLowerCase().endsWith('.pdf')) {
    const [{ downloadPublicPdf }, { processPdfEventDocument }] = await Promise.all([
      import('./pdf-download'), import('./pdf-event-processing'),
    ]);
    const result = await processPdfEventDocument(await downloadPublicPdf(url, signal), url.toString());
    candidates = result.events;
    needsReview = result.debug.pdfTextSummarized || result.debug.scanStatus !== 'completed';
  } else {
    const { processEventLink } = await import('./event-processor');
    candidates = (await processEventLink(url.toString())).events;
  }
  signal.throwIfAborted();
  const results: JobEvent[] = [];
  const reviewTitles = new Set<string>();
  let reviewReason: string | undefined = needsReview || candidates.length > 30 ? 'review-requested' : undefined;
  const events = candidates.map((event, index) => ({
    ...event,
    index,
    title: event.title?.trim() || 'Evento da verificare',
    date: toIsoDate(event.date),
    time: getEventStartTime(event.time) || '',
    location: (event.location || '').replace(/\s+/g, ' ').trim(),
    sourceUrl: event.sourceUrl || url.toString(),
  }));
  const reviewCandidates: typeof events = [];
  events.forEach((event, index) => {
    if (!candidates[index].title?.trim()) {
      reviewTitles.add(event.title);
      reviewReason ??= 'missing-data';
    }
  });
  if (needsReview || candidates.length > 30) events.forEach(event => reviewTitles.add(event.title));
  if (!events.length) {
    await prisma.$transaction(tx => finish(tx, job, 'review', { reason: 'no-events', events: [] }));
    return;
  }
  const withValidDates = events.filter(event => {
    if (isRealDate(event.date)) return true;
    reviewCandidates.push(event);
    results.push({ index: event.index, title: event.title, status: 'review' });
    reviewTitles.add(event.title);
    reviewReason ??= 'missing-data';
    return false;
  });
  const withValidSeo = withValidDates.flatMap(event => {
    const seo = parseEventSeoFields(event);
    if (!seo.ok) {
      reviewCandidates.push(event);
      results.push({ index: event.index, title: event.title, status: 'review' });
      reviewTitles.add(event.title);
      reviewReason ??= 'invalid-data';
      return [];
    }
    return [{ event, seo }];
  });
  const duplicateMatches = await Promise.all(withValidSeo.map(({ event }) => findDuplicateEvent(event)));
  const uniqueCandidates = withValidSeo.filter(({ event }, index) => {
    if (!duplicateMatches[index]) return true;
    results.push({ index: event.index, title: event.title, status: 'duplicate' });
    reviewTitles.add(event.title);
    reviewReason ??= 'duplicate';
    return false;
  });
  if (!uniqueCandidates.length) {
    await prisma.$transaction(async tx => {
      const drafts = await saveNonDuplicateReviewDrafts(tx, job, reviewCandidates, results);
      await finish(tx, job, 'review', {
        reason: reviewReason ?? 'missing-data',
        events: replaceReviewResultsWithDrafts(results, drafts),
        reviewTitles: [...reviewTitles],
      });
    });
    return;
  }
  const locations = new Map<string, Awaited<ReturnType<typeof geocodeLocation>>>();
  for (const { event } of uniqueCandidates) {
    if (locations.has(event.location)) continue;
    signal.throwIfAborted();
    locations.set(event.location, await geocodeLocation(event.location));
  }
  await prisma.$transaction(async tx => {
    await lockEventDates(tx, uniqueCandidates.map(({ event }) => event.date));
    for (const { event, seo } of uniqueCandidates) {
      if (await findDuplicateEvent(event, tx)) {
        results.push({ index: event.index, title: event.title, status: 'duplicate' });
        reviewTitles.add(event.title);
        reviewReason ??= 'duplicate';
        continue;
      }
      const { event: saved, seriesSlug } = await createEventWithSeries({
        title: event.title, description: event.description, date: event.date, time: event.time,
        location: event.location, organizer: event.organizer, category: normalizeCategory(event.category),
        price: normalizePrice(event.price), sourceUrl: event.sourceUrl || url.toString(), rawText: '',
        imageUrl: event.imageUrl || null, origin: 'user', createdById: job.ownerId,
        ...seo.fields, ...locations.get(event.location),
      }, event.seriesTitle, tx);
      results.push({ index: event.index, title: saved.title, status: 'published', eventId: saved.id, slug: generateUniqueSlug(saved.title, saved.id), ...(seriesSlug ? { seriesSlug } : {}) });
    }
    signal.throwIfAborted();
    const drafts = await saveNonDuplicateReviewDrafts(tx, job, reviewCandidates, results);
    const sortedResults = replaceReviewResultsWithDrafts(results, drafts);
    const status = sortedResults.some(event => event.status === 'published') ? 'published' : 'review';
    const reason = reviewReason ?? (status === 'review' ? 'missing-data' : undefined);
    await finish(tx, job, status, {
      ...(reason ? { reason } : {}),
      events: sortedResults,
      reviewTitles: [...reviewTitles],
    });
  }, { timeout: 15_000 });
}

export async function runEventCreationJob(id?: string, budgetMs = 220_000) {
  const job = await claim(id);
  if (!job) return false;
  try {
    await processJob(job, AbortSignal.timeout(budgetMs));
  } catch (error) {
    if (error instanceof ImageScanError && error.status < 500) {
      await prisma.$transaction(tx => finish(tx, job, 'review', { reason: error.code ?? 'missing-data', events: [] }));
    } else {
      console.warn('[event-creation] Attempt interrupted; durable retry scheduled', { id: job.id, attempt: job.attempts });
      if (job.attempts < MAX_JOB_ATTEMPTS) {
        await prisma.eventCreationJob.updateMany({
          where: lease(job),
          data: { status: 'queued', leaseToken: null, leaseUntil: null, nextAttemptAt: retryJobAt(job.attempts, new Date()) },
        });
      } else {
        await prisma.$transaction(tx => finish(tx, job, 'failed', { reason: 'attempts-exhausted', events: [] }));
      }
    }
  }
  await refreshPublished(job.id);
  return true;
}

export async function runEventCreationRecovery() {
  const now = new Date();
  const expiredWhere: Prisma.EventCreationJobWhereInput = {
    status: { in: activeStatuses },
    OR: [
      { inputExpiresAt: { lte: now } },
      { attempts: { gte: MAX_JOB_ATTEMPTS }, leaseUntil: { lte: now } },
    ],
  };
  const expiredJobs = await prisma.eventCreationJob.findMany({
    where: expiredWhere,
    select: { id: true },
  });
  if (expiredJobs.length) {
    await prisma.$transaction(async tx => {
      const ids = expiredJobs.map(job => job.id);
      await tx.eventCreationJob.updateMany({
        where: { ...expiredWhere, id: { in: ids } },
        data: { status: 'failed', leaseToken: null, leaseUntil: null },
      });
      const failedJobs = await tx.eventCreationJob.findMany({
        where: { id: { in: ids }, status: 'failed', ownerId: { not: null } },
        select: { id: true, ownerId: true },
      });
      const ownedFailedJobs = failedJobs.filter(
        (job): job is { id: string; ownerId: number } => job.ownerId !== null,
      );
      if (ownedFailedJobs.length) {
        await tx.notification.createMany({
          data: ownedFailedJobs.flatMap(job => {
            const notification = creationNotification(job, 'failed', { events: [] });
            return notification ? [notification] : [];
          }),
          skipDuplicates: true,
        });
      }
    });
  }
  await prisma.eventCreationJob.updateMany({
    where: { input: { not: null }, inputExpiresAt: { lte: now } }, data: { input: null },
  });
  await refreshPublished();
  await prisma.eventCreationJob.deleteMany({ where: { createdAt: { lte: new Date(+now - JOB_HISTORY_TTL_MS) }, cachePending: false } });
  // Drain in small batches within a single Hobby-compatible daily invocation.
  let processed = 0;
  const deadline = +now + 235_000;
  for (let batch = 0; batch < 6 && deadline - Date.now() >= 45_000; batch++) {
    const budget = deadline - Date.now();
    const pending = await prisma.eventCreationJob.findMany({
      where: eligible(new Date()), orderBy: { createdAt: 'asc' }, take: 4, select: { id: true },
    });
    if (!pending.length) break;
    const settled = await Promise.allSettled(pending.map(({ id }) => runEventCreationJob(id, budget)));
    processed += settled.filter(result => result.status === 'fulfilled' && result.value).length;
  }
  return { processed };
}

export async function kickEventCreationJob(id: string) {
  try {
    if (await runEventCreationJob(id)) await processCalendarDeliveries(10);
  } catch {
    console.warn('[event-creation] Worker interrupted; the scheduled worker will recover', { id });
  }
}
