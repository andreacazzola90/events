import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import {
  DEFAULT_JWT_MAX_AGE_SECONDS,
  REMEMBERED_JWT_MAX_AGE_SECONDS,
  SESSION_COOKIE_MAX_AGE_SECONDS,
  getAuthJwtMaxAge,
  getSafeCallbackPath,
  hasSessionCookie,
} from './auth-session.ts';

const require = createRequire(import.meta.url);
const jwt = require('next-auth/jwt');

function loadModule(path, modules) {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8');
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const context = {
    exports: {}, process, console, URL,
    require(name) {
      if (Object.hasOwn(modules, name)) return modules[name];
      throw new Error(`Unexpected import: ${name}`);
    },
  };
  vm.runInNewContext(output, context);
  return context.exports;
}

test('keeps the default JWT lifetime at 30 days unless remember-me is selected', () => {
  assert.equal(getAuthJwtMaxAge(), DEFAULT_JWT_MAX_AGE_SECONDS);
  assert.equal(getAuthJwtMaxAge({ rememberMe: false }), DEFAULT_JWT_MAX_AGE_SECONDS);
  assert.equal(getAuthJwtMaxAge({ rememberMe: 'true' }), DEFAULT_JWT_MAX_AGE_SECONDS);
  assert.equal(getAuthJwtMaxAge({ rememberMe: true }), REMEMBERED_JWT_MAX_AGE_SECONDS);
});

test('credentials login and session refresh encode the selected JWT expiry', async () => {
  const authSession = await import('./auth-session.ts');
  const auth = loadModule('../pages/api/auth/[...nextauth].ts', {
    'next-auth': { default: () => ({}), __esModule: true },
    'next-auth/providers/credentials': { default: options => options, __esModule: true },
    'next-auth/jwt': jwt,
    bcrypt: { default: { compare: async () => true }, __esModule: true },
    '@/lib/prisma': { prisma: { user: { findUnique: async () => ({
      id: 7, email: 'user@example.com', password: 'hash', role: 'user', type: 'user',
    }) } } },
    '../../../lib/auth-session': authSession,
  }).authOptions;
  for (const [choice, expected] of [['false', 30 * 86400], ['true', 365 * 86400]]) {
    const user = await auth.providers[0].authorize({
      email: 'user@example.com', password: 'password', rememberMe: choice,
    });
    const token = await auth.callbacks.jwt({ token: {}, user });
    const secret = 'test-secret';
    const encoded = await auth.jwt.encode({ secret, token });
    const decoded = await jwt.decode({ secret, token: encoded });
    assert.equal(decoded.exp - decoded.iat, expected);
    const refreshed = await auth.jwt.encode({ secret, token: decoded, maxAge: SESSION_COOKIE_MAX_AGE_SECONDS });
    const refreshedToken = await jwt.decode({ secret, token: refreshed });
    assert.equal(refreshedToken.exp - refreshedToken.iat, expected);
  }
  assert.ok(auth.session.maxAge > REMEMBERED_JWT_MAX_AGE_SECONDS);
});

test('protected route detects a genuinely expired token but not missing or valid cookies', async () => {
  const authSession = await import('./auth-session.ts');
  const proxy = loadModule('../proxy.ts', {
    'next/server': { NextResponse: {
      next: () => ({ next: true }),
      redirect: url => ({ url: url.toString() }),
    } },
    'next-auth/jwt': jwt,
    './lib/auth-session': authSession,
  }).default;
  const secret = 'test-secret';
  const previous = process.env.NEXTAUTH_SECRET_KEY;
  process.env.NEXTAUTH_SECRET_KEY = secret;
  try {
    const request = token => ({
      url: 'https://events.example/me?tab=events',
      nextUrl: new URL('https://events.example/me?tab=events'),
      headers: {},
      cookies: { getAll: () => token ? [{ name: '__Secure-next-auth.session-token', value: token }] : [] },
    });
    const expiredToken = await jwt.encode({ secret, token: {}, maxAge: -60 });
    const expired = new URL((await proxy(request(expiredToken))).url);
    assert.equal(expired.searchParams.get('sessionExpired'), '1');
    assert.equal(expired.searchParams.get('callbackUrl'), '/me?tab=events');
    const anonymous = new URL((await proxy(request(null))).url);
    assert.equal(anonymous.searchParams.has('sessionExpired'), false);
    const validToken = await jwt.encode({ secret, token: {}, maxAge: 60 });
    assert.equal((await proxy(request(validToken))).next, true);
  } finally {
    if (previous === undefined) delete process.env.NEXTAUTH_SECRET_KEY;
    else process.env.NEXTAUTH_SECRET_KEY = previous;
  }
});

test('detects only NextAuth session cookies, including chunks', () => {
  assert.equal(hasSessionCookie([{ name: 'next-auth.session-token' }]), true);
  assert.equal(hasSessionCookie([{ name: '__Secure-next-auth.session-token.0' }]), true);
  assert.equal(hasSessionCookie([{ name: 'next-auth.csrf-token' }]), false);
  assert.equal(hasSessionCookie([]), false);
});

test('accepts safe same-origin callbacks and rejects external destinations', () => {
  const origin = 'https://events.example';

  assert.equal(
    getSafeCallbackPath('/account?tab=events', origin),
    '/account?tab=events',
  );
  assert.equal(
    getSafeCallbackPath('https://events.example/me', origin),
    '/me',
  );
  assert.equal(getSafeCallbackPath('https://evil.example/', origin), null);
  assert.equal(getSafeCallbackPath('//evil.example/', origin), null);
  assert.equal(getSafeCallbackPath('https://events.example//evil.example/', origin), null);
  assert.equal(getSafeCallbackPath(null, origin), null);
});
