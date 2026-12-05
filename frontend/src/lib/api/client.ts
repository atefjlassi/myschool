import 'server-only';
import createClient from 'openapi-fetch';
import type { paths } from './schema';

/**
 * Typed client for the Spring API. Server-only: the backend URL (and, from F-003,
 * the user's token) must never reach the browser — Next.js is the BFF (ADR-0007).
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

/** Lazily created so a missing BACKEND_URL fails at request time, not at build/import time. */
export function api() {
  client ??= createApiClient();
  return client;
}
