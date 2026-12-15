import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const config = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
const routePath = '../app/api/cron/generate-instagram-story/route.ts';
const settingsPath = './instagram-story-settings.ts';
const captionPath = './weekly-social-caption.ts';
const require = createRequire(import.meta.url);
const sharp = require('sharp');

function compile(relativePath) {
  const source = readFileSync(new URL(relativePath, import.meta.url), 'utf8');
  return ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
}

function loadCaptionModule() {
  const context = { exports: {} };
  vm.runInNewContext(compile(captionPath), context);
  return context.exports;
}

function loadSettingsModule(env) {
  const context = { exports: {}, Buffer, process: { env }, require };
  vm.runInNewContext(compile(settingsPath), context);
  return context.exports;
}

function loadStoryRoute(env, events = [], { settings = null, fetchImpl, settingsAvailable = true } = {}) {
  const uploads = [];
  const fetchCalls = [];
  const renderedMarkups = [];
  const state = { settings, scanConnection: null };
  const settingsModule = loadSettingsModule(env);

  const settingsDelegate = {
    findUnique: async () => {
      if (!settingsAvailable) throw new Error('relation "InstagramStorySettings" does not exist');
      return state.settings;
    },
    upsert: async ({ create }) => {
      state.settings ??= { ...settingsModule.DEFAULT_INSTAGRAM_STORY_SCHEDULE, lastRunSlot: null, ...create };
      return state.settings;
    },
    updateMany: async ({ where, data }) => {
      const current = state.settings?.lastRunSlot ?? null;
      const slot = where.OR[1].lastRunSlot.not;
      if (!state.settings || current === slot) return { count: 0 };
      Object.assign(state.settings, data);
      return { count: 1 };
    },
    update: async ({ data }) => Object.assign(state.settings, data),
  };

  const context = {
    exports: {},
    Buffer,
    URL,
    URLSearchParams,
    AbortSignal,
    Intl,
    setTimeout,
    console: { ...console, warn: () => {} },
    fetch: async (url, init) => {
      fetchCalls.push({ url: String(url), init });
      if (!fetchImpl) throw new Error(`Unexpected fetch: ${url}`);
      return fetchImpl(String(url), init);
    },
    process: { env },
    require(name) {
      if (name === 'next/server') {
        return { NextResponse: { json: (data, options) => ({ data, status: options?.status ?? 200 }) } };
      }
      if (name === 'sharp') return sharp;
      if (name === 'react') return require('react');
      if (name === 'next/og') {
        const { ImageResponse } = require('next/og');
        return {
          ImageResponse: class extends ImageResponse {
            constructor(element, options) {
              renderedMarkups.push(JSON.stringify(element));
              super(element, options);
            }
          },
        };
      }
      if (name === '../../../../lib/instagram-story-settings') return settingsModule;
      if (name === '../../../../lib/weekly-social-caption') return loadCaptionModule();
      if (name === '@/lib/prisma') {
        return {
          prisma: {
            event: { findMany: async query => { state.eventQuery = query; return events; } },
            instagramStorySettings: settingsDelegate,
            instagramScanConnection: { findUnique: async () => state.scanConnection },
          },
        };
      }
      if (name === '@/lib/supabase') {
        return {
          getSupabaseClient: () => ({
            storage: {
              from: () => ({
                upload: async (path, body, options) => {
                  uploads.push({ path, body: Buffer.from(body), options });
                  return { error: null };
                },
                getPublicUrl: path => ({ data: { publicUrl: `https://storage.test/${path}` } }),
              }),
            },
          }),
        };
      }
      if (name === '../../../../lib/instagram-scan-connection') {
        return {
          decryptInstagramToken: value => value === 'scan-ciphertext' ? 'selected-token' : 'invalid-token',
          verifyInstagramPublishingAccount: async (token, igUserId) => {
            if (token !== 'selected-token' || igUserId !== '17841400000000001') throw new Error('instagram_permission_denied');
          },
          hasFacebookPublishPermission: async () => true,
          resolveFacebookPageAccessToken: async (token, igUserId) => ({
            facebookPageId: '123456789012345',
            facebookPageName: 'Schio de janeiro events',
            pageAccessToken: 'page-token-1234567890',
          }),
          InstagramScanError: class InstagramScanError extends Error {},
        };
      }
      throw new Error(`Unexpected dependency: ${name}`);
    },
  };
  vm.runInNewContext(compile(routePath), context);
  const route = context.exports;
  route.uploads = uploads;
  route.fetchCalls = fetchCalls;
  route.state = state;
  route.settingsModule = settingsModule;
  Object.defineProperty(route, 'renderedMarkup', { get: () => renderedMarkups.join('\n') });
  return route;
}

function cronRequest(authorization, query = '') {
  return {
    headers: { get: () => authorization },
    nextUrl: new URL(`https://example.test/api/cron/generate-instagram-story${query}`),
  };
}

function nextThursdayIso(offsetDays = 0) {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + ((4 - date.getDay() + 7) % 7) + offsetDays);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

const AUTH = 'Bearer vercel-secret';
const ENV = { CRON_SECRET_KEY: 'vercel-secret', NEXTAUTH_SECRET_KEY: 'test-secret' };
const EVERY_DAY = { publishDays: [0, 1, 2, 3, 4, 5, 6] };

test('Vercel runs a single daily cron (Hobby plan) that includes the story job', () => {
  assert.deepEqual(config.crons, [{ path: '/api/cron/daily', schedule: '0 18 * * *' }]);
  const dispatcher = readFileSync(new URL('../app/api/cron/daily/route.ts', import.meta.url), 'utf8');
  const jobs = readFileSync(new URL('./cron-jobs.ts', import.meta.url), 'utf8');
  assert.ok(dispatcher.includes('CRON_JOBS.filter'));
  assert.ok(jobs.includes('/api/cron/generate-instagram-story'));
});

test('the story endpoint accepts only CRON_SECRET_KEY and fails closed without it', async () => {
  const missingSecret = await loadStoryRoute({}).GET(cronRequest(null, '?force=1'));
  assert.equal(missingSecret.status, 503);

  const vercelOnly = await loadStoryRoute({ CRON_SECRET: 'vercel-secret' })
    .GET(cronRequest(AUTH, '?force=1'));
  assert.equal(vercelOnly.status, 503);

  const differentSecret = await loadStoryRoute({ ...ENV, CRON_SECRET: 'other-secret' })
    .GET(cronRequest('Bearer other-secret', '?force=1'));
  assert.equal(differentSecret.status, 401);

  const unauthorized = await loadStoryRoute(ENV).GET(cronRequest('Bearer wrong', '?force=1'));
  assert.equal(unauthorized.status, 401);

  const generated = await loadStoryRoute(ENV).GET(cronRequest(AUTH, '?force=1'));
  assert.equal(generated.status, 200);
  assert.equal(generated.data.status, 'success');

  const legacyGenerated = await loadStoryRoute({ CRON_SECRET_KEY: 'legacy-secret' })
    .GET(cronRequest('Bearer legacy-secret', '?force=1'));
  assert.equal(legacyGenerated.status, 200);
});

test('the story cron renders and uploads a JPEG containing events in its weekly window', async () => {
  const eventTitle = 'Concerto di prova';
  const story = loadStoryRoute(ENV, [{
    id: 1,
    title: eventTitle,
    date: nextThursdayIso(),
    time: '20:30',
    location: 'Schio',
    imageUrl: null,
  }]);

  const response = await story.GET(cronRequest(AUTH, '?force=1'));

  assert.equal(response.status, 200);
  assert.equal(response.data.totalEvents, 1);
  assert.ok(story.renderedMarkup.includes(eventTitle));
  assert.deepEqual(story.uploads.map(({ path }) => path), [
    'stories/weekly-events-latest.jpg',
    `stories/archive/weekly-events-${response.data.range.from}_to_${response.data.range.to}.jpg`,
    'social/weekly-events-feed-latest.jpg',
    `social/archive/weekly-events-feed-${response.data.range.from}_to_${response.data.range.to}.jpg`,
  ]);
  const feedMetadata = await sharp(story.uploads[2].body).metadata();
  assert.equal(feedMetadata.width, 1080);
  assert.equal(feedMetadata.height, 1350);
  assert.match(response.data.caption, /Concerto di prova/);
  assert.ok(story.uploads[0].body.subarray(0, 2).equals(Buffer.from([0xff, 0xd8])));
  assert.equal(story.uploads[0].options.contentType, 'image/jpeg');

  const metadata = await sharp(story.uploads[0].body).metadata();
  assert.equal(metadata.width, 1080);
  assert.equal(metadata.height, 1920);
});

test('the story embeds a thumbnail of the event image', async () => {
  const poster = await sharp({
    create: { width: 300, height: 400, channels: 3, background: '#d65a38' },
  }).png().toBuffer();
  const story = loadStoryRoute(ENV, [{
    id: 7,
    title: 'Mostra con locandina',
    date: nextThursdayIso(1),
    time: '18:00',
    location: 'Thiene',
    imageUrl: 'https://images.test/poster.png',
  }], {
    fetchImpl: async () => new Response(poster, { headers: { 'content-type': 'image/png' } }),
  });

  const response = await story.GET(cronRequest(AUTH, '?force=1'));

  assert.equal(response.status, 200);
  assert.deepEqual(story.fetchCalls.map(({ url }) => url), ['https://images.test/poster.png']);
  assert.ok(story.renderedMarkup.includes('data:image/jpeg;base64,'));
});

test('the chosen layout renders descriptions inline and thumbnails for 19 events', async () => {
  const poster = await sharp({
      create: { width: 100, height: 100, channels: 3, background: '#d65a38' },
  }).png().toBuffer();
  const events = Array.from({ length: 19 }, (_, index) => ({
      id: index + 1,
      title: `Evento ${index + 1}`,
      description: 'Una descrizione molto lunga con tanti dettagli da mostrare accanto al titolo e continuare nella riga seguente. '.repeat(5),
      date: nextThursdayIso(index % 7),
      time: '20:30',
      location: 'Schio',
      imageUrl: `https://images.test/${index}.png`,
  }));
  const story = loadStoryRoute(ENV, events, {
      fetchImpl: async () => new Response(poster, { headers: { 'content-type': 'image/png' } }),
  });

  const response = await story.GET(cronRequest(AUTH, '?force=1'));

  assert.equal(response.status, 200);
  assert.equal(response.data.totalEvents, 19);
  assert.equal(story.state.eventQuery.select.description, true);
  assert.equal(story.fetchCalls.length, 19);
  assert.ok(story.renderedMarkup.includes(`${events[0].title}  ·  ${events[0].description.trim()}`));
  assert.ok(story.renderedMarkup.includes('"display":"block","color":"#b2afa9","overflow":"hidden","lineClamp":2'));
  for (const event of events) assert.ok(story.renderedMarkup.includes(event.title));
});

test('the story keeps rendering when a thumbnail cannot be downloaded', async () => {
  const story = loadStoryRoute(ENV, [{
    id: 8,
    title: 'Evento senza immagine raggiungibile',
    date: nextThursdayIso(),
    time: '',
    location: 'Schio',
    imageUrl: 'https://images.test/missing.jpg',
  }], {
    fetchImpl: async () => new Response('not found', { status: 404 }),
  });

  const response = await story.GET(cronRequest(AUTH, '?force=1'));

  assert.equal(response.status, 200);
  assert.ok(!story.renderedMarkup.includes('data:image/jpeg;base64,'));
  assert.ok(story.renderedMarkup.includes('Evento senza immagine raggiungibile'));
});

test('a dense story includes every event in one page and skips thumbnails', async () => {
  const events = Array.from({ length: 30 }, (_, index) => ({
    id: index + 1,
    title: `Evento ${index + 1}`,
    date: nextThursdayIso(index % 7),
    time: '21:00',
    location: 'Schio',
    imageUrl: `https://images.test/poster-${index + 1}.jpg`,
  }));
  const story = loadStoryRoute(ENV, events);

  const response = await story.GET(cronRequest(AUTH, '?force=1'));

  assert.equal(response.status, 200);
  assert.equal(response.data.totalEvents, 30);
  for (const event of events) {
    assert.ok(story.renderedMarkup.includes(event.title), `${event.title} must be rendered`);
  }
  assert.ok(!story.renderedMarkup.includes('+ altri'), 'no overflow summary should be rendered');
  assert.ok(story.fetchCalls.length <= 4, 'dense story list skips thumbnails; only feed cover images load');
  const metadata = await sharp(story.uploads[0].body).metadata();
  assert.equal(metadata.width, 1080);
  assert.equal(metadata.height, 1920);
});

test('scheduled calls are skipped outside the configured days', async () => {
  const story = loadStoryRoute(ENV, [], {
    settings: { autoPublish: false, publishDays: [], lastRunSlot: null },
  });

  const response = await story.GET(cronRequest(AUTH));

  assert.equal(response.status, 200);
  assert.equal(response.data.status, 'skipped');
  assert.equal(story.uploads.length, 0);
});

test('a due scheduled slot runs once even if the cron fires again', async () => {
  const story = loadStoryRoute(ENV, [], {
    settings: { autoPublish: false, ...EVERY_DAY, lastRunSlot: null },
  });

  const first = await story.GET(cronRequest(AUTH));
  const second = await story.GET(cronRequest(AUTH));

  assert.equal(first.data.status, 'success');
  assert.equal(first.data.trigger, 'schedule');
  assert.equal(first.data.instagramStory.published, false);
  assert.equal(second.data.status, 'skipped');
  assert.equal(story.uploads.length, 4);
  assert.match(story.state.settings.lastRunSlot, /^\d{4}-\d{2}-\d{2}$/);
});

test('auto publish posts feed, Facebook and story with the Page token', async () => {
  const settingsModule = loadSettingsModule(ENV);
  const token = 'EAAG-test-long-lived-token-123456';
  const graphCalls = [];
  let container = 0;
  const story = loadStoryRoute(ENV, [{
    id: 1, title: 'Concerto di prova', date: nextThursdayIso(), time: '20:30',
    location: 'Schio', category: 'musica', organizer: 'Comune', imageUrl: null,
  }], {
    settings: {
      autoPublish: true,
      ...EVERY_DAY,
      lastRunSlot: null,
      igUserId: '17841400000000000',
      accessTokenEncrypted: settingsModule.encryptInstagramToken(token),
      graphApiVersion: 'v22.0',
    },
    fetchImpl: async (url, init) => {
      graphCalls.push({ url, body: init?.body ? String(init.body) : '', headers: init?.headers });
      if (url.endsWith('/17841400000000000/media')) return Response.json({ id: `container-${++container}` });
      if (url.includes('/container-')) return Response.json({ status_code: 'FINISHED' });
      if (url.endsWith('/media_publish')) return Response.json({ id: `media-${container}` });
      if (url.endsWith('/123456789012345/photos')) return Response.json({ id: 'photo-1', post_id: 'page-post-1' });
      return Response.json({ error: { message: 'unexpected' } }, { status: 400 });
    },
  });

  const response = await story.GET(cronRequest(AUTH));

  assert.equal(response.status, 200);
  assert.equal(response.data.instagramPost.published, true);
  assert.equal(response.data.facebookPost.published, true);
  assert.equal(response.data.facebookPost.postId, 'page-post-1');
  assert.equal(response.data.instagramStory.published, true);
  const postBody = new URLSearchParams(graphCalls[0].body);
  assert.equal(postBody.get('media_type'), null);
  assert.match(postBody.get('image_url'), /social\/archive\/weekly-events-feed-/);
  assert.match(postBody.get('caption'), /🎤Concerto di prova/);
  assert.match(postBody.get('caption'), /🚩Schio/);
  const facebookBody = new URLSearchParams(graphCalls[3].body);
  assert.equal(facebookBody.get('caption'), postBody.get('caption'));
  const storyBody = new URLSearchParams(graphCalls[4].body);
  assert.equal(storyBody.get('media_type'), 'STORIES');
  assert.match(storyBody.get('image_url'), /stories\/archive\/weekly-events-/);
  // Publishing uses the Page token, never the stored user token, and no token
  // appears in a URL or request body.
  assert.ok(graphCalls.every(call => call.headers.Authorization === 'Bearer page-token-1234567890'));
  assert.ok(graphCalls.every(call => !call.url.includes(token) && !call.body.includes(token) &&
    !call.url.includes('page-token') && !call.body.includes('page-token')));
  assert.equal(story.state.settings.lastInstagramPostId, 'media-1');
  assert.equal(story.state.settings.lastFacebookPostId, 'page-post-1');
  assert.equal(story.state.settings.lastInstagramStoryId, 'media-2');
  assert.equal(story.state.settings.lastMediaId, 'media-2');
  assert.equal(story.state.settings.lastError, null);
});
test('publishing without credentials fails and is reported', async () => {
  const story = loadStoryRoute(ENV, [], {
    settings: { autoPublish: false, ...EVERY_DAY, lastRunSlot: null, igUserId: null, accessTokenEncrypted: null },
  });

  const response = await story.GET(cronRequest(AUTH, '?force=1&publish=1'));

  assert.equal(response.status, 500);
  assert.match(response.data.details, /Credenziali Instagram mancanti/);
});

test('selected admin connection publishes once per week and retries skip published channels', async () => {
  const graphCalls = [];
  let container = 0;
  const story = loadStoryRoute(ENV, [], {
    settings: {
      autoPublish: false, ...EVERY_DAY, lastRunSlot: null, selectedInstagramScanUserId: 7,
      selectedInstagramScanIgUserId: '17841400000000001',
    },
    fetchImpl: async (url, init) => {
      graphCalls.push({ url, init });
      if (url.endsWith('/17841400000000001/media')) return Response.json({ id: `container-${++container}` });
      if (url.includes('/container-')) return Response.json({ status_code: 'FINISHED' });
      if (url.endsWith('/17841400000000001/media_publish')) return Response.json({ id: `media-${container}` });
      if (url.endsWith('/123456789012345/photos')) return Response.json({ post_id: 'page-post-selected' });
      return Response.json({ error: { code: 10 } }, { status: 403 });
    },
  });
  story.state.scanConnection = {
    igUserId: '17841400000000001',
    encryptedToken: 'scan-ciphertext',
    status: 'active',
    instagramContentPublishGranted: true,
    facebookPageId: '123456789012345',
    facebookPageName: 'Schio de janeiro events',
    pagesManagePostsGranted: true,
    user: { role: 'admin', type: 'user' },
  };

  const response = await story.GET(cronRequest(AUTH, '?force=1&publish=1'));

  assert.equal(response.status, 200);
  assert.equal(response.data.instagramPost.published, true);
  assert.equal(response.data.facebookPost.published, true);
  assert.equal(response.data.instagramStory.published, true);
  assert.equal(graphCalls.length, 7);
  story.state.settings.autoPublish = true;
  const scheduled = await story.GET(cronRequest(AUTH));
  assert.equal(scheduled.status, 200);
  assert.equal(scheduled.data.trigger, 'schedule');
  // Same weekly range: every channel is already published, nothing is reposted.
  assert.equal(scheduled.data.instagramStory.reason, 'already_published');
  assert.equal(graphCalls.length, 7);
  assert.ok(graphCalls.every(({ url, init }) => !url.includes('selected-token') &&
    !String(init.body || '').includes('selected-token') &&
    !url.includes('page-token') && !String(init.body || '').includes('page-token')));
});

test('manual publish can select only the story or only the post channels', async () => {
  const settingsModule = loadSettingsModule(ENV);
  const graphCalls = [];
  let container = 0;
  const story = loadStoryRoute(ENV, [], {
    settings: {
      autoPublish: false, ...EVERY_DAY, lastRunSlot: null,
      igUserId: '17841400000000000',
      accessTokenEncrypted: settingsModule.encryptInstagramToken('EAAG-test-long-lived-token-123456'),
      graphApiVersion: 'v22.0',
    },
    fetchImpl: async (url, init) => {
      graphCalls.push({ url, body: init?.body ? String(init.body) : '' });
      if (url.endsWith('/17841400000000000/media')) return Response.json({ id: `container-${++container}` });
      if (url.includes('/container-')) return Response.json({ status_code: 'FINISHED' });
      if (url.endsWith('/media_publish')) return Response.json({ id: `media-${container}` });
      if (url.endsWith('/123456789012345/photos')) return Response.json({ post_id: 'page-post-only' });
      return Response.json({ error: { message: 'unexpected' } }, { status: 400 });
    },
  });

  const storyOnly = await story.GET(cronRequest(AUTH, '?force=1&publish=1&channels=story'));
  assert.equal(storyOnly.status, 200);
  assert.equal(storyOnly.data.channels.join(','), 'story');
  assert.equal(storyOnly.data.instagramStory.published, true);
  assert.equal(storyOnly.data.instagramPost.reason, 'not_selected');
  assert.equal(storyOnly.data.facebookPost.reason, 'not_selected');
  assert.equal(story.state.settings.lastInstagramPostId, null);
  assert.equal(story.state.settings.lastFacebookPostId, null);
  assert.ok(graphCalls.every(call => !call.url.endsWith('/photos')));
  assert.equal(new URLSearchParams(graphCalls[0].body).get('media_type'), 'STORIES');

  const postOnly = await story.GET(cronRequest(AUTH, '?force=1&publish=1&channels=post,facebook'));
  assert.equal(postOnly.status, 200);
  assert.equal(postOnly.data.instagramPost.published, true);
  assert.equal(postOnly.data.facebookPost.postId, 'page-post-only');
  assert.equal(postOnly.data.instagramStory.reason, 'not_selected');
  // The story published in the previous run is kept, not republished or cleared.
  assert.equal(story.state.settings.lastInstagramStoryId, 'media-1');

  const invalid = await story.GET(cronRequest(AUTH, '?force=1&publish=1&channels=banana'));
  assert.equal(invalid.status, 400);
});

test('a partial failure is reported and the retry only publishes the missing channel', async () => {
  const settingsModule = loadSettingsModule(ENV);
  const graphCalls = [];
  let container = 0;
  let facebookFails = true;
  const story = loadStoryRoute(ENV, [], {
    settings: {
      autoPublish: true, ...EVERY_DAY, lastRunSlot: null,
      igUserId: '17841400000000000',
      accessTokenEncrypted: settingsModule.encryptInstagramToken('EAAG-test-long-lived-token-123456'),
      graphApiVersion: 'v22.0',
    },
    fetchImpl: async (url, init) => {
      graphCalls.push(url);
      if (url.endsWith('/17841400000000000/media')) return Response.json({ id: `container-${++container}` });
      if (url.includes('/container-')) return Response.json({ status_code: 'FINISHED' });
      if (url.endsWith('/media_publish')) return Response.json({ id: `media-${container}` });
      if (url.endsWith('/123456789012345/photos')) {
        return facebookFails
          ? Response.json({ error: { code: 10 } }, { status: 403 })
          : Response.json({ post_id: 'page-post-retry' });
      }
      return Response.json({ error: { message: 'unexpected' } }, { status: 400 });
    },
  });

  const first = await story.GET(cronRequest(AUTH, '?force=1&publish=1'));
  assert.equal(first.status, 500);
  assert.equal(first.data.status, 'partial-error');
  assert.equal(first.data.instagramPost.published, true);
  assert.equal(first.data.facebookPost.published, false);
  assert.equal(first.data.facebookPost.error, 'instagram_permission_denied');
  assert.equal(first.data.instagramStory.published, true);

  facebookFails = false;
  const callsBeforeRetry = graphCalls.length;
  const retry = await story.GET(cronRequest(AUTH, '?force=1&publish=1'));
  assert.equal(retry.status, 200);
  assert.equal(retry.data.facebookPost.postId, 'page-post-retry');
  assert.equal(retry.data.instagramPost.reason, 'already_published');
  assert.equal(retry.data.instagramStory.reason, 'already_published');
  // Only the Facebook photo call runs again: no duplicate Instagram posts.
  assert.deepEqual(graphCalls.slice(callsBeforeRetry), [
    'https://graph.facebook.com/v22.0/123456789012345/photos',
  ]);
});
test('an invalid selected connection fails closed instead of falling back to legacy credentials', async () => {
  const story = loadStoryRoute(ENV, [], {
    settings: {
      autoPublish: false, ...EVERY_DAY, lastRunSlot: null, selectedInstagramScanUserId: 7,
      selectedInstagramScanIgUserId: '17841400000000001',
      igUserId: '17841400000000000', accessTokenEncrypted: loadSettingsModule(ENV).encryptInstagramToken('legacy-token-1234567890'),
    },
  });
  story.state.scanConnection = null;

  const response = await story.GET(cronRequest(AUTH, '?force=1&publish=1'));

  assert.equal(response.status, 500);
  assert.match(response.data.details, /Connessione Instagram selezionata non più disponibile/);
  assert.equal(story.fetchCalls.length, 0);
  assert.equal(story.state.settings.lastError, 'instagram_selected_connection_unavailable');
});

test('a reconnect to a different Instagram account cannot silently replace the selected destination', async () => {
  const story = loadStoryRoute(ENV, [], {
    settings: {
      autoPublish: false, ...EVERY_DAY, lastRunSlot: null, selectedInstagramScanUserId: 7,
      selectedInstagramScanIgUserId: '17841400000000001',
      igUserId: '17841400000000000', accessTokenEncrypted: loadSettingsModule(ENV).encryptInstagramToken('legacy-token-1234567890'),
    },
  });
  story.state.scanConnection = {
    igUserId: '17841400000000002',
    encryptedToken: 'scan-ciphertext',
    status: 'active',
    instagramContentPublishGranted: true,
    user: { role: 'admin', type: 'user' },
  };

  const response = await story.GET(cronRequest(AUTH, '?force=1&publish=1'));

  assert.equal(response.status, 500);
  assert.match(response.data.details, /Connessione Instagram selezionata non più disponibile/);
  assert.equal(story.fetchCalls.length, 0);
});

test('without the settings table the cron falls back to env and still generates on demand', async () => {
  const story = loadStoryRoute(ENV, [], { settingsAvailable: false });

  const response = await story.GET(cronRequest(AUTH, '?force=1'));

  assert.equal(response.status, 200);
  assert.equal(response.data.instagramStory.published, false);
});
