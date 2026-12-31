import 'server-only';
import { cache } from 'react';
import { getMe } from '@/features/me/data';
import { isUuid, requireSetupAccess } from '@/features/setup/data';
import { apiFor } from '@/lib/api/client';
import { apiError } from '@/lib/api/problem';
import type { Session } from '@/lib/auth/session';
import type { Staff, StaffHistoryPage, StaffMember, StaffScope } from './types';

export const getStaff = cache(async (session: Session): Promise<Staff> => {
  const { data, error, response } = await apiFor(session).GET('/api/v1/staff', {
    cache: 'no-store',
  });
  if (!data) throw apiError('GET /api/v1/staff', response, error);
  return data;
});

/** Null: unknown, of another organization, or out of sight of this user (same answer). */
export async function getStaffMember(
  session: Session,
  userId: string,
): Promise<StaffMember | null> {
  if (!isUuid(userId)) return null;
  const { data, error, response } = await apiFor(session).GET('/api/v1/staff-members/{userId}', {
    params: { path: { userId } },
    cache: 'no-store',
  });
  if (response.status === 404) return null;
  if (!data) throw apiError('GET /api/v1/staff-members/{userId}', response, error);
  return data;
}

/** Owners only. */
export async function listStaffHistory(
  session: Session,
  userId: string,
  page: number,
): Promise<StaffHistoryPage> {
  const { data, error, response } = await apiFor(session).GET(
    '/api/v1/staff-members/{userId}/history-events',
    { params: { path: { userId }, query: { page, size: 20 } }, cache: 'no-store' },
  );
  if (!data) throw apiError('GET /api/v1/staff-members/{userId}/history-events', response, error);
  return data;
}

/**
 * Guard of the pages "Personnel" (owner or director), with what this user may give. Hiding a choice is
 * cosmetic: the API decides.
 */
export async function requireStaffAccess(locale: string) {
  const { session, tenantId, isOwner } = await requireSetupAccess();
  const [me, staff] = await Promise.all([getMe(), getStaff(session)]);
  const schools = me.establishments
    .filter((e) => e.roles.includes(isOwner ? 'OWNER' : 'DIRECTOR'))
    .map((e) => ({ id: e.id, label: (locale === 'ar' && e.nameAr) || e.nameFr }));
  const scope: StaffScope = {
    isOwner,
    roles: [
      ...(isOwner ? (['DIRECTOR'] as const) : []),
      'SECRETARY',
      'ACCOUNTANT',
      // F-111 AC-2: a teacher is always in one school, so not before there is one.
      ...(schools.length > 0 ? (['TEACHER'] as const) : []),
    ],
    schools,
    allSchools: staff.mayGiveAllSchools,
    severalSchools: staff.severalSchools,
    readOnly: me.activeTenant?.status === 'SUSPENDED',
  };
  return { session, tenantId, staff, scope };
}
