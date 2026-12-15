import { type NextRequest, NextResponse } from 'next/server';
import { isLocale, LOCALE_COOKIE, type Locale } from '@/i18n/routing';
import { authEnv } from '@/lib/auth/env';
import { startLogin } from '@/lib/auth/oidc';
import { safeReturnTo } from '@/lib/auth/return-to';
import { seal } from '@/lib/auth/session';
import { AUTH_COOKIE, cookieOptions } from '@/lib/auth/session-store';

/** Login transaction lifetime (state, nonce, PKCE verifier). */
const AUTH_TTL_SECONDS = 600;

/** UI locale: NEXT_LOCALE cookie, else the locale prefix of `returnTo`. */
function loginLocale(request: NextRequest, returnTo: string | null): Locale | null {
  const cookie = request.cookies.get(LOCALE_COOKIE)?.value;
  if (isLocale(cookie)) return cookie;
  const prefix = returnTo?.split(/[/?#]/)[1];
  return isLocale(prefix) ? prefix : null;
}

/** GET /auth/login?returnTo=/fr/... → Keycloak authorization endpoint (PKCE S256, AC-15). */
export async function GET(request: NextRequest) {
  const env = authEnv();
  const returnTo = safeReturnTo(request.nextUrl.searchParams.get('returnTo'));
  const locale = loginLocale(request, returnTo);

  let login: Awaited<ReturnType<typeof startLogin>>;
  try {
    login = await startLogin(env, { returnTo, locale });
  } catch (e) {
    console.error('OIDC discovery failed', e instanceof Error ? e.message : e);
    return noStore(
      NextResponse.redirect(
        new URL(`/${locale ?? 'fr'}/error?code=auth.providerUnavailable`, env.appUrl),
        303,
      ),
    );
  }

  const response = NextResponse.redirect(login.url, 303);
  response.cookies.set(
    AUTH_COOKIE,
    await seal(login.transaction, env.sessionKeys, AUTH_TTL_SECONDS),
    cookieOptions(AUTH_TTL_SECONDS),
  );
  return noStore(response);
}

function noStore(response: NextResponse): NextResponse {
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}
