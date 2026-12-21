import { type NextRequest, NextResponse } from 'next/server';
import createMiddleware from 'next-intl/middleware';
import { isLocale, LOCALE_COOKIE, routing } from '@/i18n/routing';
import { authEnv } from '@/lib/auth/env';
import { loginPath, PATH_HEADER } from '@/lib/auth/return-to';
import { isInvalidGrant, refreshSession } from '@/lib/auth/oidc';
import { nowSeconds, sealSession, sessionTtl } from '@/lib/auth/session';
import { CookieSessionStore, deleteChunked, SESSION_COOKIE } from '@/lib/auth/session-store';

/** Refresh when the access token expires within this window (ADR-0008 §3). */
export const REFRESH_WINDOW_SECONDS = 60;

const LOCALES = routing.locales.join('|');

/**
 * Pages that render without a session (no user data on them): exactly `/{locale}/forbidden|error`
 * and the invitation preview `/{locale}/invitations/{token}` (F-004 §10.1; `/accept` keeps the
 * session check).
 */
const PUBLIC_PAGE = new RegExp(
  `^/(?:${LOCALES})/(?:forbidden|error|invitations/[A-Za-z0-9_-]{43})$`,
);

/** Platform console under a non-French locale (`/ar/platform...` → `/fr/platform...`). */
const PLATFORM_OTHER_LOCALE = new RegExp(
  `^/(?:${routing.locales.filter((l) => l !== 'fr').join('|')})(/platform(?:/.*)?)$`,
);

/** Invitation pages carry a secret token in their URL: never send it in a Referer: `strict-origin` sends only the origin, which also keeps a real `Origin` on the logout POST (§6.6, F-006). */
const INVITATION_PAGE = new RegExp(`^/(?:${LOCALES})/invitations/`);

const intlMiddleware = createMiddleware(routing);

/**
 * Order (F-002 §8.3): 1. `/` → preferred locale; 2. next-intl; 3. session or login redirect;
 * 4. refresh < 60 s (cookie rewrite, tenant-mismatch notice, invalid_grant → login);
 * 5. `Cache-Control: private, no-store` on everything we answer.
 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  const response = await handle(request);
  return INVITATION_PAGE.test(request.nextUrl.pathname) ? originOnlyReferrer(response) : response;
}

async function handle(request: NextRequest): Promise<NextResponse> {
  const { pathname, search } = request.nextUrl;

  // 1. AC-20: cookie locale, else fr (Accept-Language deliberately ignored).
  if (pathname === '/') {
    const cookie = request.cookies.get(LOCALE_COOKIE)?.value;
    if (isLocale(cookie)) return noStore(redirectTo(request, `/${cookie}`));
    // No locale cookie and not signed in: log in without a returnTo, so the callback lands on
    // the user's saved preference (`me.user.preferredLocale`, Decision 2) instead of forcing fr.
    if (!hasSessionCookie(request)) return noStore(redirectTo(request, loginPath(null)));
    return noStore(redirectTo(request, `/${routing.defaultLocale}`));
  }

  // 1b. The platform console is French only (F-004 §10.1): pin it before anything renders.
  const consoleInOtherLocale = PLATFORM_OTHER_LOCALE.exec(pathname);
  if (consoleInOtherLocale) {
    return noStore(redirectTo(request, `/fr${consoleInOtherLocale[1]}${search}`));
  }

  // 2. Locale routing.
  const res = intlMiddleware(request);
  if (res.headers.has('location')) return noStore(res);

  const segment = pathname.split('/')[1];
  const locale = isLocale(segment) ? segment : routing.defaultLocale;
  overrideRequestHeader(res, request, PATH_HEADER, pathname + search);
  noStore(res);
  if (PUBLIC_PAGE.test(pathname)) return res;

  // 3. Session.
  const env = authEnv();
  const store = new CookieSessionStore(request.cookies, res.cookies, env.sessionKeys);
  const session = await store.get();
  if (!session) return noStore(redirectTo(request, loginPath(pathname + search)));

  // 4. Refresh.
  const now = nowSeconds();
  if (session.accessTokenExpiresAt - now >= REFRESH_WINDOW_SECONDS) return res;

  let refreshed;
  try {
    refreshed = await refreshSession(env, session);
  } catch (e) {
    if (isInvalidGrant(e)) {
      // AC-17: revoked/expired refresh token → drop the session and log in again.
      const login = noStore(redirectTo(request, loginPath(pathname + search)));
      deleteChunked(request.cookies, login.cookies, SESSION_COOKIE);
      return login;
    }
    console.error('Token refresh failed', e instanceof Error ? e.message : e);
    if (session.accessTokenExpiresAt > now) return res; // still usable a little longer
    return noStore(redirectTo(request, `/${locale}/error?code=auth.providerUnavailable`));
  }

  const written = store.writeSealed(
    await sealSession(refreshed, env.sessionKeys),
    sessionTtl(refreshed),
  );

  // Tenant changed by another session of the same user (per-user attribute, §6): never render
  // (or run a Server Action) for the old tenant silently — go home with a notice.
  if (refreshed.activeTenantId !== session.activeTenantId) {
    const notice = noStore(redirectTo(request, `/${locale}?tenantChanged=1`));
    for (const cookie of res.cookies.getAll()) notice.cookies.set(cookie);
    return notice;
  }

  // Next merges proxy Set-Cookie into this render's cookies(); belt and braces: also rewrite the
  // Cookie header passed downstream.
  for (const name of sessionCookieNames(request)) request.cookies.delete(name);
  for (const cookie of written) request.cookies.set(cookie.name, cookie.value);
  overrideRequestHeader(res, request, 'cookie', request.headers.get('cookie') ?? '');
  return res;
}

export const config = {
  // Skips Next internals, the auth and BFF route handlers (they check the session themselves and
  // must not get a locale prefix, F-102 §10.1) and static files by extension only: any other path
  // (even with a dot, e.g. `/fr/students/a.b`) gets the session check, refresh and no-store.
  matcher: [
    '/((?!_next/static/|_next/image|auth/|bff/|favicon\\.ico$|.*\\.(?:png|jpe?g|gif|svg|ico|webp|avif|woff2?|ttf|otf|txt|xml|webmanifest|map)$).*)',
  ],
};

function redirectTo(request: NextRequest, path: string): NextResponse {
  return NextResponse.redirect(new URL(path, request.url), 303);
}

function noStore(response: NextResponse): NextResponse {
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

function originOnlyReferrer(response: NextResponse): NextResponse {
  response.headers.set('Referrer-Policy', 'strict-origin');
  return response;
}

function hasSessionCookie(request: NextRequest): boolean {
  return sessionCookieNames(request).length > 0;
}

function sessionCookieNames(request: NextRequest): string[] {
  return request.cookies
    .getAll()
    .map((c) => c.name)
    .filter((n) => n === SESSION_COOKIE || n.startsWith(`${SESSION_COOKIE}.`));
}

/**
 * Sets a header on the request seen by the page (Next's `x-middleware-request-*` protocol, the one
 * `NextResponse.next({ request: { headers } })` uses). Keeps every other forwarded header.
 */
function overrideRequestHeader(
  res: NextResponse,
  request: NextRequest,
  name: string,
  value: string,
): void {
  const listed = res.headers.get('x-middleware-override-headers');
  const names = listed ? listed.split(',') : [];
  if (!listed) {
    for (const [key, v] of request.headers) {
      names.push(key);
      res.headers.set(`x-middleware-request-${key}`, v);
    }
  }
  if (!names.includes(name)) names.push(name);
  res.headers.set('x-middleware-override-headers', names.join(','));
  res.headers.set(`x-middleware-request-${name}`, value);
}
