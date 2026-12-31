import type { Access, Staff, StaffInvitation, StaffMember } from './types';

export type StaffFilters = { q: string; school: string; role: string };

export const NO_FILTERS: StaffFilters = { q: '', school: '', role: '' };

/** Without capitals and accents, so "helene" finds "Hélène". */
const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .toLowerCase()
    .trim();

/** One access answers both filters. Somebody of all the schools works in each of them. */
function accessMatches(accesses: readonly Access[], { school, role }: StaffFilters) {
  if (!school && !role) return true;
  return accesses.some(
    (a) =>
      (!role || a.role === role) && (!school || !a.establishment || a.establishment.id === school),
  );
}

const textMatches = (q: string, ...texts: Array<string | null | undefined>) =>
  texts.some((text) => text && fold(text).includes(fold(q)));

const memberMatches = (m: StaffMember, accesses: readonly Access[], filters: StaffFilters) =>
  accessMatches(accesses, filters) && textMatches(filters.q, m.displayName, m.email);

/** AC-6. The list is filtered here, in the browser: no name or e-mail is ever in an address. */
export function filterStaff(staff: Staff, filters: StaffFilters) {
  return {
    active: staff.members.filter(
      (m) => m.accesses.length > 0 && memberMatches(m, m.accesses, filters),
    ),
    stopped: staff.members.filter(
      (m) => m.accesses.length === 0 && memberMatches(m, m.stopped?.accesses ?? [], filters),
    ),
    invitations: staff.invitations.filter(
      (i: StaffInvitation) => accessMatches([i], filters) && textMatches(filters.q, i.email),
    ),
  };
}
