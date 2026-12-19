'use server';

import { cookies } from 'next/headers';
import { redirect, unstable_rethrow } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { z } from 'zod';
import { LOCALE_COOKIE, routing } from '@/i18n/routing';
import { apiFor } from '@/lib/api/client';
import { ApiError, type ErrorCode, isProblemDetail, toErrorCode } from '@/lib/api/problem';
import { authEnv } from '@/lib/auth/env';
import { cookieSessionStore, getSession, requireSession } from '@/lib/auth/get-session';
import { isInvalidGrant } from '@/lib/auth/oidc';
import { loginPath } from '@/lib/auth/return-to';
import { switchActiveTenant } from '@/lib/auth/tenant-switch';

export type ActionResult = { code: ErrorCode } | null;

const switchTenantSchema = z.object({
  organizationId: z.guid(),
  /** Active tenant the form was rendered for (BFF consistency check, §6). */
  tenantId: z.guid().nullable(),
});

/**
 * AC-23: POST active-tenant → refresh (claim check, one retry) → save the session → reload home.
 * Returns an error code on failure; never logs the user out.
 */
export async function switchTenant(input: {
  organizationId: string;
  tenantId: string | null;
}): Promise<ActionResult> {
  const parsed = switchTenantSchema.safeParse(input);
  if (!parsed.success) return { code: 'request.invalid' };

  const session = await requireSession();
  if (session.activeTenantId !== parsed.data.tenantId) return { code: 'tenant.changed' };

  let next;
  try {
    next = await switchActiveTenant(authEnv(), session, parsed.data.organizationId);
  } catch (e) {
    unstable_rethrow(e); // redirects from the API client (401 → login, 403 → forbidden)
    if (isInvalidGrant(e)) redirect(loginPath(null));
    if (e instanceof ApiError && e.code !== 'unknown') return { code: e.code };
    console.error('Tenant switch failed', e instanceof Error ? e.message : e);
    return { code: 'tenant.switchFailed' };
  }

  await (await cookieSessionStore()).set(next);
  redirect(`/${await getLocale()}`);
}

/**
 * Remembers the UI language (Decision 2): `PUT /me/preferred-locale` + NEXT_LOCALE cookie.
 * Best effort, except one case: 503 `identity.providerUnavailable` (Keycloak down, the backend saved
 * nothing) returns that code and leaves the cookie alone, so the switcher keeps the current
 * language and shows the message. Any other failure is ignored: the switch itself goes ahead.
 */
const preferredLocaleSchema = z.enum(routing.locales);

export async function setPreferredLocale(input: unknown): Promise<ActionResult> {
  const parsed = preferredLocaleSchema.safeParse(input);
  if (!parsed.success) return null;
  const locale = parsed.data;
  try {
    const session = await getSession();
    if (session) {
      const { error, response } = await apiFor(session).PUT('/api/v1/me/preferred-locale', {
        body: { locale },
      });
      if (error && response.status === 503 && isProblemDetail(error)) {
        const code = toErrorCode(error.code);
        if (code === 'identity.providerUnavailable') return { code };
      }
    }
  } catch {
    // Ignored on purpose (including API-client redirects).
  }
  (await cookies()).set(LOCALE_COOKIE, locale, { path: '/', sameSite: 'lax', maxAge: 31_536_000 });
  return null;
}
