import { type NextRequest, NextResponse } from 'next/server';
import { authEnv } from '@/lib/auth/env';
import { endSessionUrl } from '@/lib/auth/oidc';
import { CookieSessionStore } from '@/lib/auth/session-store';

/**
 * POST /auth/logout (AC-18): same-origin only (Origin must equal APP_URL, ADR-0008 §4), destroys
 * the session cookie, then RP-initiated logout at Keycloak. GET is not exported (405).
 */
export async function POST(request: NextRequest) {
  const env = authEnv();
  if (request.headers.get('origin') !== new URL(env.appUrl).origin) {
    return new NextResponse(null, { status: 403 });
  }

  const store = new CookieSessionStore(request.cookies, null, env.sessionKeys);
  const session = await store.get();

  let target: URL;
  try {
    target = await endSessionUrl(env, session?.idToken);
  } catch (e) {
    // Keycloak unreachable: the local session still ends.
    console.error('OIDC end-session URL failed', e instanceof Error ? e.message : e);
    target = new URL('/', env.appUrl);
  }

  const response = NextResponse.redirect(target, 303);
  await new CookieSessionStore(request.cookies, response.cookies, env.sessionKeys).destroy();
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}
