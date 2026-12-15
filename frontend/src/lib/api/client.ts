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
        if (!problem || !options.handledForbiddenCodes?.includes(problem.code)) {
          redirect(`/${await getLocale()}/forbidden`);
        }
      }
      return response;
    },
  };
  authed.use(middleware);
  return authed;
}
