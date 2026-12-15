'use server';

import { headers } from 'next/headers';
import { retryAfterSeconds } from '@/features/invitations/data';
import { isInvitationToken } from '@/features/invitations/token';
import { publicApi } from '@/lib/api/client';
import { isProblemDetail, toErrorCode } from '@/lib/api/problem';
import { clientIp, invitationAccountLimiter } from '@/lib/rate-limit';

export type AccountRequestResult =
  { ok: true } | { ok: false; code: string; retryAfterSeconds?: number };

/**
 * AC-3 "Create my account": asks the backend to have Keycloak email a "choose your password"
 * link. Public (no session); rate-limited per IP by the BFF (5/min) and per invitation by the
 * backend (1 per 5 min, `429` + `Retry-After`). `202` is neutral (does not reveal whether an
 * account already exists).
 */
export async function requestAccount(token: unknown): Promise<AccountRequestResult> {
  if (!isInvitationToken(token)) return { ok: false, code: 'invitation.notFound' };

  const limit = invitationAccountLimiter().check(clientIp(await headers()));
  if (!limit.allowed) {
    return { ok: false, code: 'request.rateLimited', retryAfterSeconds: limit.retryAfterSeconds };
  }

  try {
    const { error, response } = await publicApi().POST('/api/v1/invitations/{token}/account', {
      params: { path: { token } },
    });
    if (response.status === 202 || response.ok) return { ok: true };
    const code = isProblemDetail(error)
      ? toErrorCode(error.code)
      : response.status >= 500
        ? 'server.error'
        : 'unknown';
    const retry = retryAfterSeconds(response.headers.get('Retry-After'));
    return retry === undefined
      ? { ok: false, code }
      : { ok: false, code, retryAfterSeconds: retry };
  } catch (e) {
    console.error('Invitation account request failed', e instanceof Error ? e.name : 'unknown');
    return { ok: false, code: 'server.error' };
  }
}
