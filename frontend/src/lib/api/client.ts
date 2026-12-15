import 'server-only';
import { redirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import createClient, { type Middleware } from 'openapi-fetch';
import { currentPath, loginPath } from '@/lib/auth/get-session';
import type { Session } from '@/lib/auth/session';
import { readProblem } from './problem';
import type { paths } from './schema';

/**
 * Typed client for the Spring API. Server-only: the backend URL and the user's token never reach
 * the browser — Next.js is the BFF (ADR-0007).
 */
export function createApiClient(baseUrl: string | undefined = process.env.BACKEND_URL) {
  if (!baseUrl) {
    throw new Error(
      'BACKEND_URL is not set. Define it in the environment (see frontend/.env.example).',
    );
  }
  return createClient<paths>({ baseUrl });
}

/** Header correlating a BFF call with backend logs and audit rows (F-004 §3). */
export const REQUEST_ID_HEADER = 'X-Request-Id';

/** Masks secrets in a logged API path: invitation tokens never reach the logs (F-004 §6.6). */
export function maskPath(path: string): string {
  return path.replace(
    /\/invitations\/(?![0-9a-f]{8}-[0-9a-f]{4}-)[^/?#]+/gi,
    '/invitations/:token',
  );
}

/**
 * Sends a fresh `X-Request-Id` (backend pattern `^[A-Za-z0-9-]{8,64}$`) on every call and logs
 * failed calls with it (method, masked path, status) — never bodies, tokens or personal data.
 */
const requestIdMiddleware: Middleware = {
  onRequest({ request }) {
    request.headers.set(REQUEST_ID_HEADER, crypto.randomUUID());
    return request;
  },
  onResponse({ request, response }) {
    if (response.status >= 500 || response.status === 409 || response.status === 429) {
      console.warn(
        'API call failed',
        request.method,
        maskPath(new URL(request.url).pathname),
        response.status,
        request.headers.get(REQUEST_ID_HEADER),
      );
    }
    return response;
  },
};

let client: ReturnType<typeof createApiClient> | undefined;

/** Unauthenticated client (`system/info`). Lazily created so `next build` needs no BACKEND_URL. */
export function api() {
  client ??= createApiClient();
  return client;
}

export type ApiForOptions = {
  /** 403 codes the caller handles itself (e.g. `tenant.forbidden` on a tenant switch). */
  handledForbiddenCodes?: readonly string[];
};

/**
 * Unauthenticated client for public operations (invitation preview and account setup): no bearer,
 * a request id per call. A new instance per call, like `apiFor`.
 */
export function publicApi() {
  const anonymous = createApiClient();
  anonymous.use(requestIdMiddleware);
  return anonymous;
}

/**
 * 403 codes never turned into the forbidden page: `organization.suspended` (F-004 AC-8) is
 * returned so the action shows the translated message (reads still work, only writes fail).
 */
const ALWAYS_HANDLED_FORBIDDEN = ['organization.suspended'];

/**
 * Client acting as the signed-in user (AC-19): a new instance per call, never a module-level
 * client holding a token. 401 → re-login (back to the current page); 403 → translated forbidden
 * page, unless the caller handles that 403 code.
 */
export function apiFor(session: Session, options: ApiForOptions = {}) {
  const authed = createApiClient();
  const middleware: Middleware = {
    onRequest({ request }) {
      request.headers.set('Authorization', `Bearer ${session.accessToken}`);
      return request;
    },
    async onResponse({ response }) {
      if (response.status === 401) {
        redirect(loginPath(await currentPath()));
      }
      if (response.status === 403) {
        const problem = await readProblem(response);
        if (problem?.code === 'organization.archived') {
          // AC-9: the archived organization can never be the active tenant.
          redirect(`/${await getLocale()}/forbidden?code=organization.archived`);
        }
        if (
          !problem ||
          !(
            ALWAYS_HANDLED_FORBIDDEN.includes(problem.code) ||
            options.handledForbiddenCodes?.includes(problem.code)
          )
        ) {
          redirect(`/${await getLocale()}/forbidden`);
        }
      }
      return response;
    },
  };
  authed.use(requestIdMiddleware, middleware);
  return authed;
}
