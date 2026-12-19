import { type NextRequest, NextResponse } from 'next/server';
import { fetchMe } from '@/features/me/data';
import { apiFor } from '@/lib/api/client';
import { PLATFORM_CONSOLE_PATH } from '@/features/shell/nav-items';
import { isLocale, LOCALE_COOKIE, routing } from '@/i18n/routing';
import { authEnv } from '@/lib/auth/env';
import { CALLBACK_PATH, completeLogin } from '@/lib/auth/oidc';
import { isPlatformPath, safeReturnTo, withLocale } from '@/lib/auth/return-to';
import { authTransactionSchema, type Session, unseal } from '@/lib/auth/session';
import { AUTH_COOKIE, cookieOptions, CookieSessionStore } from '@/lib/auth/session-store';
import { switchActiveTenant } from '@/lib/auth/tenant-switch';

/**
 * GET /auth/callback: state/nonce/PKCE checks → code grant → `GET /me` → ensure an active tenant
 * (first organization if none, §6) → NEXT_LOCALE from the user's preference if unset → session
 * cookie → 303 to `returnTo` or `/{locale}`.
 *
 * F-007 §4 ("CP4 rule after CP0"): Keycloak's stored locale follows the app preference (the
 * backend writes it on `PUT /me/preferred-locale`), so an ID-token `locale` that differs from
 * `me.user.preferredLocale` (read before any update) means the user switched language on the
 * login page. Then the `returnTo` locale segment is swapped (platform console excepted, AC-35),
 * NEXT_LOCALE is set, and the preference is saved (best effort, G4). A missing or unsupported
 * claim keeps today's rule (AC-36).
 */
export async function GET(request: NextRequest) {
  const env = authEnv();
  const transaction = await unseal(
    request.cookies.get(AUTH_COOKIE)?.value,
    env.sessionKeys,
    authTransactionSchema,
  );
  const cookieLocale = request.cookies.get(LOCALE_COOKIE)?.value;
  const fallbackLocale = isLocale(cookieLocale)
    ? cookieLocale
    : isLocale(transaction?.locale)
      ? transaction.locale
      : routing.defaultLocale;

  if (!transaction) {
    // Expired (10 min) or missing login transaction: start over.
    return finish(NextResponse.redirect(new URL('/auth/login', env.appUrl), 303));
  }

  let session: Session;
  let idTokenLocale: unknown;
  try {
    // Rebuilt on APP_URL so redirect_uri matches the registered one behind any proxy.
    ({ session, idTokenLocale } = await completeLogin(
      env,
      new URL(CALLBACK_PATH + request.nextUrl.search, env.appUrl),
      transaction,
    ));
  } catch (e) {
    console.error('OIDC callback failed', e instanceof Error ? e.message : e);
    return finish(errorRedirect(env.appUrl, fallbackLocale, 'auth.loginFailed'));
  }

  let me: Awaited<ReturnType<typeof fetchMe>>;
  try {
    me = await fetchMe(session);
  } catch (e) {
    console.error('GET /me after login failed', e instanceof Error ? e.message : e);
    return finish(errorRedirect(env.appUrl, fallbackLocale, 'server.error'));
  }

  if (!me.activeTenant && me.organizations.length > 0) {
    try {
      session = await switchActiveTenant(env, session, me.organizations[0].id);
    } catch (e) {
      // Not fatal: the shell shows "no active organization" and the header switcher.
      console.warn('Initial tenant selection failed', e instanceof Error ? e.message : e);
    }
  }

  const claim = isLocale(idTokenLocale) ? idTokenLocale : null;
  const switched = claim !== null && claim !== me.user.preferredLocale;
  const locale = switched ? claim : isLocale(cookieLocale) ? cookieLocale : me.user.preferredLocale;
  // F-004 §10: a platform admin without organization lands on the console (French-only).
  const home =
    me.user.platformAdmin && me.organizations.length === 0 ? PLATFORM_CONSOLE_PATH : `/${locale}`;
  // Sealed by /auth/login after safeReturnTo; checked again before it becomes a redirect.
  const returnTo = safeReturnTo(transaction.returnTo);
  const target = returnTo
    ? switched && !isPlatformPath(returnTo)
      ? withLocale(returnTo, claim)
      : returnTo
    : home;
  const response = NextResponse.redirect(new URL(target, env.appUrl), 303);
  const cookieValue =
    switched && !isPlatformPath(target)
      ? claim
      : !isLocale(cookieLocale)
        ? me.user.preferredLocale
        : null;
  if (cookieValue) {
    response.cookies.set(LOCALE_COOKIE, cookieValue, {
      path: '/',
      sameSite: 'lax',
      maxAge: 31_536_000,
    });
  }
  if (switched) {
    try {
      // openapi-fetch answers HTTP errors with `{ error }`, it does not throw.
      const { response } = await apiFor(session).PUT('/api/v1/me/preferred-locale', {
        body: { locale: claim },
      });
      if (!response.ok) {
        console.warn('Saving the login-page language failed', response.status);
      }
    } catch (e) {
      // Best effort (G4): the redirect and the cookie already carry the switch.
      console.warn('Saving the login-page language failed', e instanceof Error ? e.message : e);
    }
  }
  await new CookieSessionStore(request.cookies, response.cookies, env.sessionKeys).set(session);
  return finish(response);

  function finish(res: NextResponse): NextResponse {
    res.cookies.set(AUTH_COOKIE, '', cookieOptions(0));
    res.headers.set('Cache-Control', 'private, no-store');
    return res;
  }
}

function errorRedirect(appUrl: string, locale: string, code: string): NextResponse {
  return NextResponse.redirect(new URL(`/${locale}/error?code=${code}`, appUrl), 303);
}
