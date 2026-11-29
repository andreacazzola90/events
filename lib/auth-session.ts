export const DEFAULT_JWT_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
export const REMEMBERED_JWT_MAX_AGE_SECONDS = 365 * 24 * 60 * 60;
// Keep an expired token briefly so a protected-route redirect can explain the logout.
export const SESSION_COOKIE_MAX_AGE_SECONDS = REMEMBERED_JWT_MAX_AGE_SECONDS + 7 * 24 * 60 * 60;

export function getAuthJwtMaxAge(token?: unknown) {
  const rememberMe = typeof token === 'object'
    && token !== null
    && 'rememberMe' in token
    && token.rememberMe === true;
  return rememberMe
    ? REMEMBERED_JWT_MAX_AGE_SECONDS
    : DEFAULT_JWT_MAX_AGE_SECONDS;
}

export function hasSessionCookie(
  cookies: Iterable<{ name: string }>,
): boolean {
  const sessionCookieNames = [
    'next-auth.session-token',
    '__Secure-next-auth.session-token',
  ];

  for (const { name } of cookies) {
    if (sessionCookieNames.some((cookieName) =>
      name === cookieName || name.startsWith(`${cookieName}.`)
    )) {
      return true;
    }
  }

  return false;
}

export function getSafeCallbackPath(
  callbackUrl: string | null | undefined,
  origin: string,
): string | null {
  if (!callbackUrl) return null;

  try {
    const url = new URL(callbackUrl, origin);
    if (url.origin !== origin) return null;
    const path = `${url.pathname}${url.search}${url.hash}`;
    if (!path.startsWith('/') || path.startsWith('//')) return null;
    return path;
  } catch {
    return null;
  }
}
