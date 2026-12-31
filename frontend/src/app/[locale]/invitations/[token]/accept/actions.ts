'use server';

import { redirect, unstable_rethrow } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { isInvitationToken } from '@/features/invitations/token';
import { apiFor } from '@/lib/api/client';
import { ApiError, isProblemDetail, toErrorCode } from '@/lib/api/problem';
import { authEnv } from '@/lib/auth/env';
import { cookieSessionStore, requireSession } from '@/lib/auth/get-session';
import { isInvalidGrant } from '@/lib/auth/oidc';
import { loginPath } from '@/lib/auth/return-to';
import { switchActiveTenant } from '@/lib/auth/tenant-switch';

export type AcceptResult = { code: string } | null;

/**
 * AC-3/AC-4 (F-004 §6.5): accept as the signed-in user, then the existing tenant switch
 * (`POST /me/active-tenant` → refresh → claim check) and the setup wizard, or the home page.
 * Errors come back as codes (`invitation.emailMismatch`, `invitation.expired`, …).
 */
export async function acceptInvitation(token: unknown): Promise<AcceptResult> {
  if (!isInvitationToken(token)) return { code: 'invitation.notFound' };
  const session = await requireSession();

  let organizationId: string;
  let owner: boolean;
  try {
    const { data, error, response } = await apiFor(session, {
      handledForbiddenCodes: ['invitation.emailMismatch'],
    }).POST('/api/v1/invitations/{token}/accept', { params: { path: { token } } });
    if (!data) {
      return {
        code: isProblemDetail(error)
          ? toErrorCode(error.code)
          : response.status >= 500
            ? 'server.error'
            : 'unknown',
      };
    }
    organizationId = data.organizationId;
    owner = data.role === 'OWNER';
  } catch (e) {
    unstable_rethrow(e);
    console.error('Invitation accept failed', e instanceof Error ? e.name : 'unknown');
    return { code: 'server.error' };
  }

  let next;
  try {
    next = await switchActiveTenant(authEnv(), session, organizationId);
  } catch (e) {
    unstable_rethrow(e);
    if (isInvalidGrant(e)) redirect(loginPath(null));
    if (e instanceof ApiError && e.code !== 'unknown') return { code: e.code };
    console.error('Tenant switch after acceptance failed', e instanceof Error ? e.message : e);
    // The membership exists; accepting again is idempotent for this user, so a retry works.
    return { code: 'tenant.switchFailed' };
  }
  await (await cookieSessionStore()).set(next);
  // The owner sets the school up; the staff arrives on the home page (F-107 AC-17).
  redirect(`/${await getLocale()}${owner ? '/setup' : ''}`);
}
