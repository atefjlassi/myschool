import 'server-only';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { authEnv } from './env';
import { loginPath, PATH_HEADER, safeReturnTo } from './return-to';
import type { Session } from './session';
import { CookieSessionStore } from './session-store';

export { loginPath, PATH_HEADER };

/** Writable store for Route Handlers and Server Actions (cookies can be set there). */
export async function cookieSessionStore(): Promise<CookieSessionStore> {
  const jar = await cookies();
  return new CookieSessionStore(jar, jar, authEnv().sessionKeys);
}

/** Session of the current request, or null. Cached per request (React `cache`). */
export const getSession = cache(async (): Promise<Session | null> => {
  const jar = await cookies();
  return new CookieSessionStore(jar, null, authEnv().sessionKeys).get();
});

/** Current page path as seen by proxy.ts, for redirects back after login. */
export async function currentPath(): Promise<string | null> {
  return safeReturnTo((await headers()).get(PATH_HEADER));
}

/**
 * The session or a redirect to login. Every protected layout, page and Server Action calls it:
 * never rely on proxy.ts alone (Next.js data-security guide).
 */
export async function requireSession(): Promise<Session> {
  const session = await getSession();
  if (!session) redirect(loginPath(await currentPath()));
  return session;
}
