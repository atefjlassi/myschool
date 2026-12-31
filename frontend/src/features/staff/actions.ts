'use server';

import {
  type AccessInput,
  accessSchema,
  fieldCodes,
  idSchema,
  type InvitationInput,
  invitationSchema,
  versionSchema,
} from './schemas';
import type { ActionResult, StaffInvitation, StaffIssued, StaffMember } from './types';
import { INVALID, write } from './write';

/** AC-7. The link is in the answer only: it is shown once and never stored. */
export async function inviteStaff(
  tenantId: string,
  input: InvitationInput,
): Promise<ActionResult<StaffIssued>> {
  const parsed = invitationSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: fieldCodes(parsed.error) };
  const { place, ...body } = parsed.data;
  return write(tenantId, 'Invite staff', (api) =>
    api.POST('/api/v1/staff-invitations', { body: { ...body, establishmentId: place } }),
  );
}

export async function resendInvitation(
  tenantId: string,
  invitationId: string,
): Promise<ActionResult<StaffIssued>> {
  if (!idSchema.safeParse(invitationId).success) return INVALID;
  return write(tenantId, 'Resend staff invitation', (api) =>
    api.POST('/api/v1/staff-invitations/{invitationId}/resend', {
      params: { path: { invitationId } },
    }),
  );
}

export async function cancelInvitation(
  tenantId: string,
  invitationId: string,
): Promise<ActionResult<StaffInvitation>> {
  if (!idSchema.safeParse(invitationId).success) return INVALID;
  return write(tenantId, 'Cancel staff invitation', (api) =>
    api.POST('/api/v1/staff-invitations/{invitationId}/revoke', {
      params: { path: { invitationId } },
    }),
  );
}

export async function addAccess(
  tenantId: string,
  userId: string,
  input: AccessInput,
): Promise<ActionResult<StaffMember>> {
  if (!idSchema.safeParse(userId).success) return INVALID;
  const parsed = accessSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: fieldCodes(parsed.error) };
  const { role, place } = parsed.data;
  return write(tenantId, 'Add staff access', (api) =>
    api.POST('/api/v1/staff-members/{userId}/accesses', {
      params: { path: { userId } },
      body: { role, establishmentId: place },
    }),
  );
}

export async function changeAccess(
  tenantId: string,
  userId: string,
  access: { id: string; version: number },
  input: AccessInput,
): Promise<ActionResult<StaffMember>> {
  if (!validAccess(userId, access)) return INVALID;
  const parsed = accessSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: fieldCodes(parsed.error) };
  const { role, place } = parsed.data;
  return write(tenantId, 'Change staff access', (api) =>
    api.POST('/api/v1/staff-members/{userId}/accesses/{accessId}/change', {
      params: { path: { userId, accessId: access.id } },
      body: { role, establishmentId: place, version: access.version },
    }),
  );
}

export async function removeAccess(
  tenantId: string,
  userId: string,
  access: { id: string; version: number },
): Promise<ActionResult<StaffMember>> {
  if (!validAccess(userId, access)) return INVALID;
  return write(tenantId, 'Remove staff access', (api) =>
    api.POST('/api/v1/staff-members/{userId}/accesses/{accessId}/remove', {
      params: { path: { userId, accessId: access.id } },
      body: { version: access.version },
    }),
  );
}

export async function stopStaff(
  tenantId: string,
  userId: string,
): Promise<ActionResult<StaffMember>> {
  if (!idSchema.safeParse(userId).success) return INVALID;
  return write(tenantId, 'Stop staff member', (api) =>
    api.POST('/api/v1/staff-members/{userId}/stop', { params: { path: { userId } } }),
  );
}

const validAccess = (userId: unknown, access: { id: string; version: number }) =>
  idSchema.safeParse(userId).success &&
  idSchema.safeParse(access?.id).success &&
  versionSchema.safeParse(access?.version).success;
