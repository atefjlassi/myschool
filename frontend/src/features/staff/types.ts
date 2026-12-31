import type { components } from '@/lib/api/schema';

type S = components['schemas'];

export type Staff = S['Staff'];
export type StaffMember = S['StaffMember'];
export type StaffAccess = S['StaffAccess'];
export type StaffInvitation = S['StaffInvitation'];
export type StaffRole = S['StaffRole'];
export type StaffHistoryPage = S['StaffHistoryPage'];
export type StaffHistoryEvent = S['StaffHistoryEvent'];
export type StaffIssued = S['StaffInvitationIssued'];

/** One role in one place, today or before; no place means all the schools. */
export type Access = Pick<S['StaffPastAccess'], 'role' | 'establishment'>;

export type School = { id: string; label: string };

/** What the user may give, and how places are shown. */
export type StaffScope = {
  /** Owner: also sees owners and the history. */
  isOwner: boolean;
  /** Roles this user may give. */
  roles: readonly StaffRole[];
  /** Schools this user may choose. */
  schools: readonly School[];
  /** "Toutes les écoles" may be chosen. */
  allSchools: boolean;
  /** The organization has several schools: places are asked and shown. */
  severalSchools: boolean;
  /** The organization is suspended: nothing can be changed. */
  readOnly: boolean;
};

export type ActionFailure = {
  ok: false;
  code?: string;
  fieldErrors?: Record<string, string>;
  /** Of `request.rateLimited`. */
  retryAfterSeconds?: number;
};

export type ActionResult<T> = { ok: true; data: T } | ActionFailure;
