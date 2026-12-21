import 'server-only';
import { type NextRequest, NextResponse } from 'next/server';
import { createApiClient, REQUEST_ID_HEADER } from '@/lib/api/client';
import { authEnv } from '@/lib/auth/env';
import { isInvalidGrant, refreshSession } from '@/lib/auth/oidc';
import { nowSeconds, sealSession, type Session, sessionTtl } from '@/lib/auth/session';
import { CookieSessionStore } from '@/lib/auth/session-store';

/**
 * Plumbing of the F-102 BFF route handlers (`/bff/*`, spec Design §10.1): the only live calls of
 * client components (phone lookup, family search). Same-origin POST only, the session cookie gives
 * the user's token, the backend URL and token never reach the browser. Nothing but the status and
 * the request id is ever logged: phones, names and search terms are personal data (AC-34).
 *
 * `/bff/*` is outside proxy.ts, so the handler refreshes a token that expires within a minute
 * itself (same rules as the proxy, ADR-0008 §3) and writes the new session cookie on its answer.
 * A refresh refused by Keycloak, or a token the backend rejects, answers
 * `401 auth.sessionExpired`: the client shows "Session expirée, reconnectez-vous".
 */
export const SESSION_EXPIRED = 'auth.sessionExpired';
const REFRESH_WINDOW_SECONDS = 60;

export type BffContext = {
  session: Session;
  api: ReturnType<typeof createApiClient>;
  /** Sets `Cache-Control` and, after a refresh, the new session cookie. */
  finish: (response: NextResponse) => Promise<NextResponse>;
};

const noStore = (res: NextResponse) => {
  res.headers.set('Cache-Control', 'private, no-store');
  return res;
};

export const bffJson = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  noStore(NextResponse.json(body, { status, headers }));

export const bffProblem = (status: number, code: string, headers: Record<string, string> = {}) =>
  bffJson({ status, code }, status, headers);

/**
 * Origin check + session (refreshed when about to expire); the error response otherwise
 * (403 cross-origin, 401 no session / session expired, 409 tenant changed elsewhere).
 */
export async function bffContext(request: NextRequest): Promise<BffContext | NextResponse> {
  const env = authEnv();
  if (request.headers.get('origin') !== new URL(env.appUrl).origin) {
    return bffProblem(403, 'auth.forbidden');
  }
  const current = await new CookieSessionStore(request.cookies, null, env.sessionKeys).get();
  if (!current || !current.activeTenantId) return bffProblem(401, 'auth.unauthenticated');

  let session = current;
  let refreshed = false;
  if (current.accessTokenExpiresAt - nowSeconds() < REFRESH_WINDOW_SECONDS) {
    try {
      session = await refreshSession(env, current);
      refreshed = true;
    } catch (e) {
      if (isInvalidGrant(e) || current.accessTokenExpiresAt <= nowSeconds()) {
        return bffProblem(401, SESSION_EXPIRED);
      }
      // Keycloak unreachable but the token is still usable for a few seconds.
      console.error('Token refresh failed', e instanceof Error ? e.name : 'error');
    }
  }
  if (session.activeTenantId !== current.activeTenantId) {
    // Another session of the user switched organization: never answer for the old one.
    return bffProblem(409, 'tenant.changed');
  }

  const api = createApiClient();
  api.use({
    onRequest({ request: outgoing }) {
      outgoing.headers.set('Authorization', `Bearer ${session.accessToken}`);
      outgoing.headers.set(REQUEST_ID_HEADER, crypto.randomUUID());
      return outgoing;
    },
  });
  const finish = async (response: NextResponse) => {
    if (refreshed) {
      new CookieSessionStore(request.cookies, response.cookies, env.sessionKeys).writeSealed(
        await sealSession(session, env.sessionKeys),
        sessionTtl(session),
      );
    }
    return noStore(response);
  };
  return { session, api, finish };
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
  if (response.status === 401) return bffProblem(401, SESSION_EXPIRED);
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
