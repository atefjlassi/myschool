import 'server-only';
import { type NextRequest, NextResponse } from 'next/server';
import { createApiClient, REQUEST_ID_HEADER } from '@/lib/api/client';
import { authEnv } from '@/lib/auth/env';
import { nowSeconds, type Session } from '@/lib/auth/session';
import { CookieSessionStore } from '@/lib/auth/session-store';

/**
 * Plumbing of the F-102 BFF route handlers (`/bff/*`, spec Design §10.1): the only live calls of
 * client components (phone lookup, family search). Same-origin POST only, the session cookie gives
 * the user's token, the backend URL and token never reach the browser. Nothing but the status and
 * the request id is ever logged: phones, names and search terms are personal data (AC-34).
 */
export type BffContext = { session: Session; api: ReturnType<typeof createApiClient> };

const noStore = (res: NextResponse) => {
  res.headers.set('Cache-Control', 'private, no-store');
  return res;
};

export const bffJson = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  noStore(NextResponse.json(body, { status, headers }));

export const bffProblem = (status: number, code: string, headers: Record<string, string> = {}) =>
  bffJson({ status, code }, status, headers);

/** Origin check + session; the error response otherwise (403 cross-origin, 401 no session). */
export async function bffContext(request: NextRequest): Promise<BffContext | NextResponse> {
  const env = authEnv();
  if (request.headers.get('origin') !== new URL(env.appUrl).origin) {
    return bffProblem(403, 'auth.forbidden');
  }
  const session = await new CookieSessionStore(request.cookies, null, env.sessionKeys).get();
  if (!session || session.accessTokenExpiresAt <= nowSeconds() || !session.activeTenantId) {
    return bffProblem(401, 'auth.unauthenticated');
  }
  const api = createApiClient();
  api.use({
    onRequest({ request: outgoing }) {
      outgoing.headers.set('Authorization', `Bearer ${session.accessToken}`);
      outgoing.headers.set(REQUEST_ID_HEADER, crypto.randomUUID());
      return outgoing;
    },
  });
  return { session, api };
}

/** Request body as JSON, or `null`. */
export async function bffBody(request: NextRequest): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json();
    return typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Maps a failed backend call to the browser: status + code only (never the body). */
export function bffFailure(operation: string, response: Response, error: unknown): NextResponse {
  const code =
    typeof (error as { code?: unknown } | null)?.code === 'string'
      ? (error as { code: string }).code
      : response.status >= 500
        ? 'server.error'
        : 'unknown';
  if (response.status >= 500) {
    console.warn(`${operation} failed`, response.status, response.headers.get(REQUEST_ID_HEADER));
  }
  const retryAfter = response.headers.get('Retry-After');
  return bffProblem(response.status, code, retryAfter ? { 'Retry-After': retryAfter } : {});
}
