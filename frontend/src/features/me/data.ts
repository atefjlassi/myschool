import 'server-only';
import { cache } from 'react';
import { apiFor } from '@/lib/api/client';
import { apiError } from '@/lib/api/problem';
import type { components } from '@/lib/api/schema';
import { requireSession } from '@/lib/auth/get-session';
import type { Session } from '@/lib/auth/session';

export type CurrentUser = components['schemas']['CurrentUser'];
export type OrganizationSummary = components['schemas']['OrganizationSummary'];
export type MembershipRole = components['schemas']['MembershipRole'];

/** `GET /api/v1/me` with an explicit session (used by /auth/callback before the cookie exists). */
export async function fetchMe(session: Session): Promise<CurrentUser> {
  const { data, error, response } = await apiFor(session).GET('/api/v1/me', { cache: 'no-store' });
  if (!data) throw apiError('GET /api/v1/me', response, error);
  return data;
}

/** Current user of this request; one backend call per render (React `cache`, AC-22). */
export const getMe = cache(async (): Promise<CurrentUser> => fetchMe(await requireSession()));
