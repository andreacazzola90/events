import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import sharp from 'sharp';
import { NextRequest, NextResponse } from 'next/server.js';

const require = createRequire(import.meta.url);
const policy = await import('./event-creation-job-policy.ts');
const notificationPolicy = await import('./notification-policy.ts');
const reviewDrafts = await import('./event-review-drafts.ts');
const id = '99339bb4-b3aa-41c5-8535-770b1905e59d';
const secret = 'a'.repeat(64);
const upload = await sharp({ create: { width: 40, height: 40, channels: 3, background: '#ec1342' } }).png().toBuffer();
const compile = path => ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

const routeCode = compile('../app/api/event-creation-jobs/route.ts');
const statusCode = compile('../app/api/event-creation-jobs/[id]/route.ts');
const workerCode = compile('./event-creation-worker.ts');

function load(code, modules) {
  const context = {
    exports: {}, AbortSignal, Buffer, Date, Error, File, TextDecoder, Uint8Array, URL, performance, process: { env: {} },
    console: { warn() {} },
    require(name) {
      if (Object.hasOwn(modules, name)) return modules[name];
      if (name.endsWith('/event-creation-job-policy') || name === './event-creation-job-policy') return policy;
      if (name === './notification-policy') return notificationPolicy;
      if (name === './event-review-drafts') return reviewDrafts;
      if (name === 'sharp') return { default: sharp };
      if (name === 'server-only') return {};
      if (name.startsWith('node:')) return require(name);
      throw new Error(`Unexpected import ${name}`);
    },
  };
  vm.runInNewContext(code, context);
  return context.exports;
}

test('accepts a typical high-resolution phone photo within the pixel limit', async () => {
  const photo = await sharp({ create: { width: 4032, height: 3024, channels: 3, background: '#ec1342' } }).jpeg().toBuffer();
  const tx = {
    $executeRaw: async () => {},
    eventCreationJob: {
      findUnique: async () => null,
      count: async () => 0,
      create: async () => {},
    },
  };
  const route = load(routeCode, {
    'next/server': { after: () => {} },
    '../../../lib/event-creation-job-access': {
      jobOwnerId: async () => null,
      jobResponse: (body, status, headers) => NextResponse.json(body, { status, headers }),
    },
    '../../../lib/pdf-url': { validatePublicScanUrl: async value => new URL(value) },
    '@/lib/prisma': { prisma: { $transaction: operation => operation(tx) } },
  });
  const post = bytes => route.POST(new NextRequest('https://events.test/api/event-creation-jobs', {
    method: 'POST', body: bytes,
    headers: { 'Content-Type': 'image/jpeg', 'Idempotency-Key': id, 'X-Event-Job-Secret': secret },
  }));
  const response = await post(photo);
  assert.equal(response.status, 202, JSON.stringify(await response.json()));
  const boundary = await sharp({ create: { width: 4001, height: 33, channels: 3, background: '#ec1342' } }).jpeg().toBuffer();
  assert.equal((await post(boundary)).status, 202);
  const tooManyPixels = await sharp({ create: { width: 4001, height: 4000, channels: 3, background: '#ec1342' } }).jpeg().toBuffer();
  assert.equal((await post(tooManyPixels)).status, 422);
  const tooWide = await sharp({ create: { width: 8001, height: 65, channels: 3, background: '#ec1342' } }).jpeg().toBuffer();
  assert.equal((await post(tooWide)).status, 422);
  const tooNarrow = await sharp({ create: { width: 5000, height: 32, channels: 3, background: '#ec1342' } }).jpeg().toBuffer();
  assert.equal((await post(tooNarrow)).status, 422);
});

test('returns a measurable quick receipt after a durable insert, independent of the worker; retries preserve the row', async t => {
  const after = [];
  let saved;
  const tx = {
    $executeRaw: async () => {},
    eventCreationJob: {
      findUnique: async () => saved,
      count: async () => 0,
      create: async ({ data }) => { saved = { ...data, status: 'queued' }; },
    },
  };
  const access = {
    jobOwnerId: async () => null,
    jobResponse: (body, status, headers) => NextResponse.json(body, { status, headers }),
  };
  let kickCount = 0;
  const route = load(routeCode, {
    'next/server': { after: task => after.push(task) },
    '../../../lib/event-creation-worker': { kickEventCreationJob: async () => { kickCount++; } },
    '../../../lib/event-creation-job-access': access,
    '../../../lib/pdf-url': { validatePublicScanUrl: async value => new URL(value) },
    '@/lib/prisma': { prisma: { $transaction: operation => operation(tx) } },
  });
  const request = (key = secret, bytes = upload) => new NextRequest('https://events.test/api/event-creation-jobs', {
    method: 'POST', body: bytes,
    headers: { 'Content-Type': 'image/png', 'Idempotency-Key': id, 'X-Event-Job-Secret': key },
  });
  const response = await route.POST(request());
  assert.equal(response.status, 202);
  assert.match(response.headers.get('server-timing'), /^enqueue;dur=\d+\.\d$/);
  t.diagnostic(`Local mocked PostgreSQL enqueue: ${response.headers.get('server-timing')}`);
  assert.deepEqual(await response.json(), { id, status: 'queued' });
  assert.equal(kickCount, 0);
  assert.equal(after.length, 1);
  assert.equal(saved.secretHash, policy.jobHash(secret));
  assert.deepEqual(Buffer.from(saved.input), upload);
  const initial = saved;
  assert.equal((await route.POST(request())).status, 202);
  assert.equal(saved, initial);
  assert.equal((await route.POST(request('b'.repeat(64)))).status, 404);
  assert.equal((await route.POST(request(secret, await sharp(upload).negate().png().toBuffer()))).status, 409);
  assert.equal((await route.POST(request(secret, Buffer.alloc(policy.MAX_JOB_IMAGE_BYTES + 1)))).status, 413);
});

test('job access requires its owner or its anonymous capability and rechecks publication before linking', async () => {
  let owner = null;
  let eventPublished = false;
  let job = { ownerId: null, secretHash: policy.jobHash(secret), status: 'review', inputExpiresAt: new Date(Date.now() + 60_000), outcome: { reason: 'duplicate', events: [] } };
  const privateJobHeaders = { 'Cache-Control': 'private, no-store' };
  const route = load(statusCode, {
    'next/server': { NextResponse },
    '../../../../lib/event-creation-job-access': {
      privateJobHeaders, jobOwnerId: async () => owner,
      jobResponse: (body, status) => NextResponse.json(body, { status, headers: privateJobHeaders }),
    },
    '../../../../lib/slug-utils': { generateUniqueSlug: () => 'visible-42' },
    '@/lib/prisma': { prisma: {
      eventCreationJob: { findUnique: async () => job },
      event: { findMany: async ({ where }) => {
        assert.equal(where.isPublished, true);
        return eventPublished ? [{ id: 42, title: 'Concerto' }] : [];
      } },
    } },
  });
  const get = (key, suffix = '') => route.GET(new NextRequest(`https://events.test/api/event-creation-jobs/${id}${suffix}`, {
    headers: key ? { 'X-Event-Job-Secret': key } : undefined,
  }), { params: Promise.resolve({ id }) });
  assert.equal((await get(null, '?input=1')).status, 404);
  const review = await get(secret, '?input=1');
  assert.equal(review.headers.get('cache-control'), 'private, no-store');
  assert.equal(review.headers.get('content-type'), 'application/json');
  assert.equal('canReview' in await review.json(), false);
  job = { ...job, ownerId: 42, secretHash: null, status: 'published', outcome: { events: [{ index: 0, status: 'published', title: 'Concerto', eventId: 42, slug: 'now-private' }] } };
  assert.equal((await get(secret)).status, 404);
  owner = 42;
  const result = await (await get(null)).json();
  assert.equal(result.events[0].slug, undefined);
  assert.equal(result.events[0].title, 'Concerto');
  eventPublished = true;
  const visible = await (await get(null)).json();
  assert.equal(visible.events[0].slug, 'visible-42');
  assert.equal(visible.events[0].title, 'Concerto');
  const noSource = await get(null, '?input=1');
  assert.equal(noSource.status, 200);
  assert.equal(noSource.headers.get('content-type'), 'application/json');
});

test('a crashed lease is reclaimed once; the full image is published and notified when crop verification fails', async () => {
  const phonePhoto = await sharp({ create: { width: 4032, height: 3024, channels: 3, background: '#ec1342' } }).jpeg().withMetadata({ orientation: 6 }).toBuffer();
  let status = 'processing';
  let expired = true;
  let claimToken;
  let outcome;
  let transactionOpen = false;
  let writes = 0;
  let invalidations = 0;
  const notifications = [];
  const model = {
    updateManyAndReturn: async ({ where, data }) => {
      assert.equal(where.attempts.lt, 3);
      assert.equal(where.OR[1].status, 'processing');
      assert.ok(where.OR[1].leaseUntil.lte <= new Date());
      if (!expired) return [];
      expired = false;
      claimToken = data.leaseToken;
      return [{ id, status, attempts: 2, leaseToken: claimToken, input: phonePhoto, ownerId: 17, mimeType: 'image/jpeg' }];
    },
    updateMany: async ({ where, data }) => {
      if (where.leaseToken) {
        assert.equal(where.leaseToken, claimToken);
        assert.equal(transactionOpen, true, 'public commit and final state must share a transaction');
      }
      if (data.status) status = data.status;
      if (data.outcome) outcome = data.outcome;
      return { count: 1 };
    },
    findMany: async () => outcome ? [{ id, outcome }] : [],
  };
  const prisma = {
    eventCreationJob: model,
    $transaction: async operation => {
      transactionOpen = true;
      const result = await operation({
        eventCreationJob: model,
        notification: { create: async ({ data }) => { notifications.push(data); } },
      });
      transactionOpen = false;
      return result;
    },
  };
  const worker = load(workerCode, {
    '../app/lib/prisma': { prisma },
    '../app/api/process-image/scan': {
      ImageScanError: class extends Error {},
      scanPosterImage: async file => {
        assert.equal(file.type, 'image/jpeg', 'the source image is safely re-encoded');
        const metadata = await sharp(Buffer.from(await file.arrayBuffer())).metadata();
        assert.equal(metadata.width, 3000, 'the full image is resized and oriented when crop verification fails');
        assert.equal(metadata.height, 4000);
        return { events: [{ title: 'Rassegna', date: '2030-10-12', time: '20:00', location: 'Schio', category: 'Music' }] };
      },
    },
    '../app/lib/google-calendar': { processCalendarDeliveries: async () => {} },
    '../app/lib/supabase': { getSupabaseClient: () => ({ storage: { from: () => ({
      upload: async (_, content) => {
        assert.equal((await sharp(content).metadata()).format, 'jpeg');
        return { error: null };
      },
      getPublicUrl: () => ({ data: { publicUrl: 'https://storage.test/cover.jpg' } }),
    }) } }) },
    './verify-poster-cover': { verifyPosterCover: async file => {
      const metadata = await sharp(Buffer.from(await file.arrayBuffer())).metadata();
      assert.equal(metadata.width, 3000);
      assert.equal(metadata.height, 4000);
      return { crop: undefined, reason: 'bounds-rejected' };
    } },
    './event-series-create': { createEventWithSeries: async (data, _, tx) => {
      assert.equal(tx.eventCreationJob, model);
      assert.equal(data.createdById, 17);
      assert.equal(data.rawText, '');
      assert.equal(data.originalImageUrl, undefined);
      return { event: { id: ++writes, title: data.title }, seriesSlug: 'series' };
    } },
    './event-duplicates': { findDuplicateEvent: async () => null, lockEventDates: async () => {} },
    './slug-utils': { generateUniqueSlug: () => 'event-1' },
    './poster-sections': { extractEventSections: async () => [] },
    './event-utils': { toIsoDate: value => value },
    './event-seo-fields': { parseEventSeoFields: () => ({ ok: true, fields: {} }) },
    './event-display': { getEventStartTime: value => value },
    './geocoding': { geocodeLocation: async () => ({}) },
    './public-event-cache': { invalidatePublicEvents: ({ slug }) => {
      assert.equal(slug, 'event-1');
      assert.equal(transactionOpen, false);
      invalidations++;
      return true;
    } },
    './poster-fingerprint': { savePosterFingerprint: async () => {} },
  });
  assert.deepEqual(await Promise.all([worker.runEventCreationJob(id), worker.runEventCreationJob(id)]), [true, false]);
  assert.equal(status, 'published');
  assert.equal(writes, 1);
  assert.equal(invalidations, 1);
  assert.equal(notifications.length, 1);
  assert.match(notifications[0].message, /Rassegna/);
  assert.match(notifications[0].message, /ritaglio.*non è stato verificato/i);
  assert.equal(notifications[0].href, '/events/event-1');
});

test('link submission is durably queued and rejects invalid public URLs', async () => {
  let saved;
  const tx = {
    $executeRaw: async () => {},
    eventCreationJob: {
      findUnique: async () => saved,
      count: async () => 0,
      create: async ({ data }) => { saved = { ...data, status: 'queued' }; },
    },
  };
  const route = load(routeCode, {
    'next/server': { after: () => {} },
    '../../../lib/event-creation-job-access': {
      jobOwnerId: async () => null,
      jobResponse: (body, status, headers) => NextResponse.json(body, { status, headers }),
    },
    '../../../lib/pdf-url': { validatePublicScanUrl: async value => {
      if (!value.startsWith('https://public.test/')) throw new Error('URL non valido.');
      return new URL(value);
    } },
    '@/lib/prisma': { prisma: { $transaction: operation => operation(tx) } },
  });
  const post = value => route.POST(new NextRequest('https://events.test/api/event-creation-jobs', {
    method: 'POST', body: value,
    headers: { 'Content-Type': 'text/uri-list', 'Idempotency-Key': id, 'X-Event-Job-Secret': secret },
  }));
  assert.equal((await post('http://localhost/')).status, 400);
  assert.equal(saved, undefined);
  assert.equal((await post('https://public.test/event')).status, 202);
  assert.equal(saved.mimeType, 'text/uri-list');
  assert.equal(Buffer.from(saved.input).toString(), 'https://public.test/event');
});

test('queued link publishes valid candidates and notifies for missing data or duplicates by name', async () => {
  for (const duplicate of [false, true]) {
    let status;
    let outcome;
    let writes = 0;
    let draftWrites = 0;
    let inTransaction = false;
    const notifications = [];
    const invalidatedSlugs = [];
    const model = {
      updateManyAndReturn: async ({ data }) => [{
        id, attempts: 1, leaseToken: data.leaseToken, input: Buffer.from('https://public.test/event'),
        ownerId: 17, mimeType: 'text/uri-list',
      }],
      updateMany: async ({ data }) => {
        if (data.status === 'published') assert.equal(inTransaction, true);
        status = data.status ?? status;
        outcome = data.outcome ?? outcome;
        return { count: 1 };
      },
      findMany: async () => outcome ? [{ id, outcome }] : [],
    };
    const event = { title: 'Concerto', description: 'Musica', date: '2030-10-12', time: '20:00', location: 'Schio', category: 'music', organizer: 'Comune', price: 'Gratis', sourceUrl: 'https://public.test/event' };
    const worker = load(workerCode, {
      '../app/lib/prisma': { prisma: {
        eventCreationJob: model,
        $transaction: async operation => {
          inTransaction = true;
          try {
            return await operation({
              eventCreationJob: model,
              event: { create: async ({ data }) => {
                draftWrites++;
                assert.equal(data.createdById, 17);
                assert.equal(data.isPublished, false);
                return { id: 100 + draftWrites, title: data.title };
              } },
              notification: { create: async ({ data }) => { notifications.push(data); } },
            });
          }
          finally { inTransaction = false; }
        },
      } },
      '../app/api/process-image/scan': { ImageScanError: class extends Error {} },
      '../app/lib/google-calendar': {}, '../app/lib/supabase': {},
      './verify-poster-cover': {}, './event-series-create': { createEventWithSeries: async data => {
        writes++;
        assert.equal(data.createdById, 17);
        return { event: { id: 42, title: data.title }, seriesSlug: null };
      } },
      './event-duplicates': { findDuplicateEvent: async candidate =>
        candidate.title === 'Duplicato' || (duplicate && candidate.title === 'Concerto'),
      lockEventDates: async () => {} },
      './slug-utils': { generateUniqueSlug: (_, eventId) => eventId === 42 ? 'concerto-42' : `draft-${eventId}` },
      './poster-sections': {}, './event-utils': { toIsoDate: value => value, normalizeCategory: value => value, normalizePrice: value => value },
      './event-seo-fields': { parseEventSeoFields: () => ({ ok: true, fields: {} }) },
      './event-display': { getEventStartTime: value => value },
      './geocoding': { geocodeLocation: async () => ({}) },
      './public-event-cache': { invalidatePublicEvents: ({ slug }) => {
        invalidatedSlugs.push(slug);
        return true;
      } },
      './poster-fingerprint': {},
      './pdf-url': { validatePublicScanUrl: async value => new URL(value) },
      './event-processor': { processEventLink: async () => ({ events: [
        event,
        { ...event, title: 'Duplicato' },
        { ...event, title: '', date: '2030-10-13' },
        { ...event, title: 'Senza data', date: '' },
      ] }) },
    });
    await worker.runEventCreationJob(id);
    assert.equal(status, 'published');
    assert.equal(writes, duplicate ? 1 : 2);
    assert.equal(draftWrites, 1);
    assert.equal(invalidatedSlugs.length, writes);
    assert.ok(invalidatedSlugs.every(Boolean));
    assert.ok(outcome.events.some(item => item.title === 'Evento da verificare' && item.status === 'published'));
    assert.ok(outcome.events.some(item => item.title === 'Senza data' && item.status === 'review' && item.slug === 'draft-101'));
    assert.ok(outcome.events.some(item => item.title === 'Duplicato' && item.status === 'duplicate'));
    if (duplicate) assert.ok(outcome.events.some(item => item.title === 'Concerto' && item.status === 'duplicate'));
    assert.equal(notifications.length, 1);
    assert.equal(notifications[0].href, '/events/draft-101/edit');
    assert.match(notifications[0].message, /Evento da verificare/);
    assert.match(notifications[0].message, /Senza data/);
    assert.match(notifications[0].message, /Duplicato/);
    if (!duplicate) assert.match(notifications[0].message, /Concerto/);
  }
});
