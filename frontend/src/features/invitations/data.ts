import 'server-only';
import { publicApi } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import { isInvitationToken } from './token';

export type InvitationPreview = components['schemas']['InvitationPreview'];

export type PreviewResult =
  | { kind: 'preview'; preview: InvitationPreview }
  | { kind: 'notFound' }
  | { kind: 'rateLimited' }
  | { kind: 'error' };

/**
 * Public preview (AC-5): no bearer. Malformed tokens never reach the backend (same uniform
 * "not found" answer). The token is never logged (the API client masks it).
 */
export async function getInvitationPreview(token: string): Promise<PreviewResult> {
  if (!isInvitationToken(token)) return { kind: 'notFound' };
  try {
    const { data, response } = await publicApi().GET('/api/v1/invitations/{token}', {
      params: { path: { token } },
      cache: 'no-store',
    });
    if (data) return { kind: 'preview', preview: data };
    if (response.status === 404) return { kind: 'notFound' };
    if (response.status === 429) return { kind: 'rateLimited' };
    return { kind: 'error' };
  } catch (e) {
    console.error('Invitation preview failed', e instanceof Error ? e.name : 'unknown');
    return { kind: 'error' };
  }
}

/** Seconds from a `Retry-After` header (delta-seconds or HTTP date), if any. */
export function retryAfterSeconds(header: string | null, now = Date.now()): number | undefined {
  if (!header) return undefined;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds);
  const date = Date.parse(header);
  return Number.isNaN(date) ? undefined : Math.max(0, Math.ceil((date - now) / 1000));
}
