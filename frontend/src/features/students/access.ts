import type { components } from '@/lib/api/schema';
import type { MembershipRole } from './types';

export type UserEstablishment = components['schemas']['UserEstablishment'];

/** Roles that write students (registration, sibling add, edits): spec rule 10. */
export const WRITE_ROLES: readonly MembershipRole[] = ['OWNER', 'DIRECTOR', 'SECRETARY'];

/**
 * Establishments where the user holds one of `roles` (`/me.establishments[].roles`, review #6):
 * an ACCOUNTANT of E2 who is SECRETARY of E1 is offered E1 only in the registration select.
 * The backend still checks the scope of the body establishment (403).
 */
export function establishmentsWithRole(
  establishments: readonly UserEstablishment[],
  roles: readonly MembershipRole[],
): UserEstablishment[] {
  return establishments.filter((e) => e.roles.some((r) => roles.includes(r)));
}
