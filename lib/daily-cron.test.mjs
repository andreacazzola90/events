import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const routePath = '../app/api/cron/daily/route.ts';

const ALL_SETTINGS = [
  'visitpedemontana',
  'google-calendar',
  'instagram-story',
  'instagram-scan',
  'crop-learning-cleanup',
  'personal-telegram-cleanup',
  'event-creation',
].map((key) => ({ key, enabled: true }));

function loadDailyCron(env, fetchImpl, settings = ALL_SETTINGS) {
  const source = readFileSync(new URL(routePath, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const calls = [];
  const records = new Map();
  function loadHelper(path) {
    const source = readFileSync(new URL(path, import.meta.url), 'utf8');
    const compiled = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const local = { ...context, exports: {} };
    vm.runInNewContext(compiled, local);
    return local.exports;
  }
  const context = {
    exports: {},
    Buffer,
    URL,
    AbortSignal,
    console: { ...console, error: () => {} },
    process: { env },
    Date,
    fetch: async (url, init) => {
      calls.push({ path: new URL(url).pathname, origin: new URL(url).origin, authorization: init.headers.authorization, redirect: init.redirect });
      return fetchImpl(new URL(url).pathname, new URL(url), init);
    },
    require(name) {
      if (name.endsWith('/cron-jobs')) return loadHelper('./cron-jobs.ts');
      if (name.endsWith('/cron-dispatch')) return loadHelper('./cron-dispatch.ts');
      if (name.endsWith('/cron-job-settings')) return {
        getCronJobSettings: async () => {
          if (settings instanceof Error) throw settings;
          return settings;
        },
      };
      if (name === 'node:crypto') return require('node:crypto');
      if (name === '@/lib/prisma') return { prisma: { cronJobRun: {
        upsert: async ({ where, update, create }) => records.set(where.jobKey, { ...(records.get(where.jobKey) || create), ...update }),
        updateMany: async ({ where, data }) => {
          const current = records.get(where.jobKey);
          if (current?.startedAt?.getTime() === where.startedAt.getTime()) records.set(where.jobKey, { ...current, ...data });
          return { count: current ? 1 : 0 };
        },
      } } };
      if (name.endsWith('/event-creation-job-access')) {
        return { jobResponse: (data, options) => ({ data, status: options?.status ?? 200 }) };
      }
      if (name.endsWith('/event-creation-worker')) return { runEventCreationRecovery: async () => ({}) };
      if (name === 'next/server') {
        return { NextResponse: { json: (data, options) => ({ data, status: options?.status ?? 200 }) } };
      }
      throw new Error(`Unexpected dependency: ${name}`);
    },
  };
  vm.runInNewContext(compiled, context);
  context.exports.calls = calls;
  context.exports.records = records;
  return context.exports;
}

const require = (await import('node:module')).createRequire(import.meta.url);

function request(authorization, origin = 'https://events.test') {
  return {
    headers: { get: () => authorization },
    nextUrl: new URL('/api/cron/daily', origin),
  };
}

const JOBS = [
  '/api/cron/scrape-visitpedemontana',
  '/api/cron/sync-google-calendar',
  '/api/cron/generate-instagram-story',
  '/api/cron/scan-instagram',
  '/api/cron/cleanup-crop-learning',
  '/api/cron/cleanup-personal-telegram',
  '/api/cron/event-creation-jobs',
];

test('every cron route rejects CRON_SECRET alone and tokens that do not match CRON_SECRET_KEY', async () => {
  for (const path of ['/api/cron/daily', ...JOBS]) {
    const source = readFileSync(new URL(`../app${path}/route.ts`, import.meta.url), 'utf8');
    const compiled = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    for (const key of [undefined, '', 'app-secret']) {
      const context = {
        exports: {},
        Buffer,
        Date,
        process: { env: { CRON_SECRET: 'vercel-secret', CRON_SECRET_KEY: key } },
        require(name) {
          if (name === 'node:crypto') return require(name);
          if (name.endsWith('/event-creation-job-access')) {
            return { jobResponse: (data, options) => ({
              data,
              status: typeof options === 'number' ? options : options?.status ?? 200,
            }) };
          }
          if (name.endsWith('/event-creation-worker')) return { runEventCreationRecovery: async () => ({}) };
          if (name === 'next/server') {
            return { NextResponse: { json: (data, options) => ({ data, status: options?.status ?? 200 }) } };
          }
          return new Proxy({}, {
            get() { throw new Error(`Unauthorized request accessed ${name}`); },
          });
        },
      };
      vm.runInNewContext(compiled, context);
      const response = await context.exports.GET(request('Bearer vercel-secret'));
      assert.equal(response.status, key || path === '/api/cron/scrape-visitpedemontana' ? 401 : 503, `${path}, KEY=${key}`);
    }
  }
});

test('the daily cron fails closed without secrets and rejects wrong tokens', async () => {
  const ok = async () => Response.json({ status: 'success' });

  const missing = loadDailyCron({}, ok);
  assert.equal((await missing.GET(request('Bearer x'))).status, 503);

  const wrong = loadDailyCron({ CRON_SECRET_KEY: 'vercel-secret' }, ok);
  assert.equal((await wrong.GET(request('Bearer nope'))).status, 401);
  assert.equal(wrong.calls.length, 0);
});

test('the daily cron ignores CRON_SECRET and requires CRON_SECRET_KEY', async () => {
  const ok = async () => Response.json({ status: 'success' });
  const vercelOnly = loadDailyCron({ CRON_SECRET: 'vercel-secret' }, ok);
  assert.equal((await vercelOnly.GET(request('Bearer vercel-secret'))).status, 503);
  assert.equal(vercelOnly.calls.length, 0);
  assert.equal(vercelOnly.records.size, 0);

  const different = loadDailyCron({ CRON_SECRET: 'vercel-secret', CRON_SECRET_KEY: 'app-secret' }, ok);
  assert.equal((await different.GET(request('Bearer vercel-secret'))).status, 401);
  assert.equal(different.calls.length, 0);
  assert.equal(different.records.size, 0);
  assert.equal((await different.GET(request('Bearer app-secret'))).status, 200);
});

test('the daily cron runs every scheduled job forwarding the cron authorization', async () => {
  const cron = loadDailyCron({ CRON_SECRET_KEY: 'vercel-secret' }, async () => Response.json({ status: 'success' }));

  const response = await cron.GET(request('Bearer vercel-secret'));

  assert.equal(response.status, 200);
  assert.equal(response.data.status, 'success');
  assert.equal(cron.records.get('daily-dispatch').status, 'completed');
  assert.equal(JSON.parse(cron.records.get('daily-dispatch').resultJson).jobs.length, JOBS.length);
  assert.deepEqual([...response.data.excluded], []);
  assert.deepEqual(cron.calls.map(({ path }) => path).sort(), [...JOBS].sort());
  assert.ok(cron.calls.every(({ authorization }) => authorization === 'Bearer vercel-secret'));
});

test('a non-JSON HTTP 200 response is reported as a failed job', async () => {
  const cron = loadDailyCron(
    { CRON_SECRET_KEY: 'vercel-secret' },
    async () => new Response('<!DOCTYPE html><html></html>', {
      status: 200,
      headers: { 'content-type': 'text/html' },
    }),
  );

  const response = await cron.GET(request('Bearer vercel-secret'));

  assert.equal(response.data.status, 'partial-error');
  assert.deepEqual([...response.data.failed].sort(), [
    'crop-learning-cleanup',
    'event-creation',
    'google-calendar',
    'instagram-scan',
    'instagram-story',
    'personal-telegram-cleanup',
    'visitpedemontana',
  ]);
  assert.ok(response.data.jobs.every((job) => job.ok === false));
  assert.match(response.data.jobs[0].error, /Expected JSON response/);
});

test('production dispatch uses the configured public origin instead of a protected deployment origin', async () => {
  const cron = loadDailyCron({
    CRON_SECRET_KEY: 'vercel-secret',
    VERCEL_ENV: 'production',
    NEXTAUTH_URL: 'https://public.test',
  }, async (_path, url) => url.origin === 'https://public.test'
    ? Response.json({ status: 'success' })
    : new Response('<!DOCTYPE html><html class="dash"></html>', { headers: { 'content-type': 'text/html' } }));

  const response = await cron.GET(request('Bearer vercel-secret', 'https://protected-deployment.test'));

  assert.equal(response.data.status, 'success');
  assert.ok(cron.calls.every(({ origin, redirect }) => origin === 'https://public.test' && redirect === 'manual'));
});

test('production dispatch fails closed for a missing or invalid public origin', async () => {
  for (const url of [undefined, 'http://public.test', 'https://user:pass@public.test', 'https://public.test/path']) {
    const cron = loadDailyCron({ CRON_SECRET_KEY: 'vercel-secret', VERCEL_ENV: 'production', NEXTAUTH_URL: url },
      async () => Response.json({ status: 'success' }));
    const response = await cron.GET(request('Bearer vercel-secret'));
    assert.equal(response.data.status, 'partial-error');
    assert.equal(cron.calls.length, 0);
    assert.match(response.data.jobs[0].error, /NEXTAUTH_URL/);
  }
});

test('redirect responses are reported without following them', async () => {
  const cron = loadDailyCron({ CRON_SECRET_KEY: 'vercel-secret' }, async () =>
    new Response(null, { status: 302, headers: { location: 'https://vercel.com/login' } }));
  const response = await cron.GET(request('Bearer vercel-secret'));
  assert.equal(response.data.status, 'partial-error');
  assert.ok(cron.calls.every(({ redirect }) => redirect === 'manual'));
  assert.match(response.data.jobs[0].error, /redirect/i);
});

test('a failing job does not stop the others and is reported as partial error', async () => {
  const cron = loadDailyCron({ CRON_SECRET_KEY: 'legacy' }, async (path) => {
    if (path === '/api/cron/sync-google-calendar') {
      return Response.json({ error: 'Google Calendar non configurato' }, { status: 503 });
    }
    if (path === '/api/cron/scrape-visitpedemontana') throw new Error('network down');
    if (path === '/api/cron/scan-instagram') return Response.json({ status: 'partial-error', expired: 1 });
    return Response.json({ status: 'skipped', reason: 'not_scheduled' });
  });

  const response = await cron.GET(request('Bearer legacy'));

  assert.equal(response.status, 200);
  assert.equal(response.data.status, 'partial-error');
  assert.deepEqual([...response.data.failed].sort(), ['google-calendar', 'instagram-scan', 'visitpedemontana']);
  const story = response.data.jobs.find(({ key }) => key === 'instagram-story');
  assert.equal(story.ok, true);
  assert.equal(story.data.status, 'skipped');
  assert.equal(cron.records.get('daily-dispatch').status, 'failed');
});

test('the daily cron only dispatches enabled jobs and lists disabled jobs as excluded', async () => {
  const settings = ALL_SETTINGS.map((setting) => ({
    ...setting,
    enabled: setting.key === 'event-creation' || setting.key === 'instagram-story',
  }));
  const cron = loadDailyCron(
    { CRON_SECRET_KEY: 'vercel-secret' },
    async () => Response.json({ status: 'success' }),
    settings,
  );

  const response = await cron.GET(request('Bearer vercel-secret'));

  assert.equal(response.status, 200);
  assert.equal(response.data.status, 'success');
  assert.deepEqual(cron.calls.map(({ path }) => path).sort(), [
    '/api/cron/event-creation-jobs',
    '/api/cron/generate-instagram-story',
  ]);
  assert.deepEqual(Array.from(response.data.excluded, ({ key }) => key).sort(), [
    'crop-learning-cleanup',
    'google-calendar',
    'instagram-scan',
    'personal-telegram-cleanup',
    'visitpedemontana',
  ]);
  assert.ok(response.data.excluded.every(({ status }) => status === 'excluded'));
});

test('the daily cron permits all jobs disabled and fails closed when settings cannot be read', async () => {
  const disabled = loadDailyCron(
    { CRON_SECRET_KEY: 'vercel-secret' },
    async () => Response.json({ status: 'success' }),
    ALL_SETTINGS.map((setting) => ({ ...setting, enabled: false })),
  );
  const disabledResponse = await disabled.GET(request('Bearer vercel-secret'));
  assert.equal(disabledResponse.status, 200);
  assert.equal(disabledResponse.data.status, 'success');
  assert.equal(disabled.calls.length, 0);
  assert.equal(disabledResponse.data.jobs.length, 0);
  assert.equal(disabledResponse.data.excluded.length, JOBS.length);

  const unavailable = loadDailyCron(
    { CRON_SECRET_KEY: 'vercel-secret' },
    async () => Response.json({ status: 'success' }),
    new Error('database unavailable'),
  );
  const unavailableResponse = await unavailable.GET(request('Bearer vercel-secret'));
  assert.equal(unavailableResponse.status, 503);
  assert.equal(unavailableResponse.data.error, 'cron_settings_unavailable');
  assert.equal(unavailable.calls.length, 0);
  assert.equal(unavailable.records.size, 0);
});

test('a partially completed scraper run is reported as a failed daily job', async () => {
  const cron = loadDailyCron({ CRON_SECRET_KEY: 'vercel-secret' }, async (path) =>
    Response.json({ status: path === '/api/cron/scrape-visitpedemontana' ? 'partial' : 'success' }),
  );

  const response = await cron.GET(request('Bearer vercel-secret'));

  assert.equal(response.data.status, 'partial-error');
  assert.deepEqual(Array.from(response.data.failed), ['visitpedemontana']);
  assert.equal(cron.records.get('daily-dispatch').status, 'failed');
});
