'use server';

import { revalidatePath } from 'next/cache';
import { unstable_rethrow } from 'next/navigation';
import { retryAfterSeconds } from '@/features/invitations/data';
import { apiFor } from '@/lib/api/client';
import { fieldErrorsOf, isProblemDetail, toErrorCode } from '@/lib/api/problem';
import { requireSession } from '@/lib/auth/get-session';
import type { Session } from '@/lib/auth/session';
import {
  type AccessInput,
  accessSchema,
  fieldCodes,
  idSchema,
  type InvitationInput,
  invitationSchema,
  versionSchema,
} from './schemas';
import type {
  ActionFailure,
  ActionResult,
  StaffInvitation,
  StaffIssued,
  StaffMember,
} from './types';

const INVALID: ActionFailure = { ok: false, code: 'request.invalid' };

type Api = ReturnType<typeof apiFor>;

/** One write: the session of the page, the call, then the pages that show the staff. */
async function write<T>(
  tenantId: unknown,
  operation: string,
  run: (api: Api) => Promise<{ data?: T; error?: unknown; response: Response }>,
): Promise<ActionResult<T>> {
  const session: Session = await requireSession();
  if (typeof tenantId !== 'string' || session.activeTenantId !== tenantId) {
    return { ok: false, code: 'tenant.changed' };
  }
  try {
    const { data, error, response } = await run(
      apiFor(session, { handledForbiddenCodes: ['auth.forbidden', 'staff.accessNotAllowed'] }),
    );
    if (!response.ok || data === undefined) return failure(response, error);
    revalidatePath('/[locale]/settings/staff', 'layout');
    return { ok: true, data };
  } catch (e) {
    unstable_rethrow(e);
    // Never the e-mail, the name nor the link.
    console.error(`${operation} failed`, e instanceof Error ? e.name : 'error');
    return { ok: false, code: 'server.error' };
  }
}

function failure(response: Response, error: unknown): ActionFailure {
  const fieldErrors = fieldErrorsOf(error);
  const code = isProblemDetail(error)
    ? toErrorCode(error.code)
    : response.status >= 500
      ? 'server.error'
      : 'unknown';
  const retry = retryAfterSeconds(response.headers.get('Retry-After'));
  return {
    ok: false,
    ...(code === 'request.invalid' && Object.keys(fieldErrors).length > 0
      ? { fieldErrors }
      : { code }),
    ...(retry === undefined ? {} : { retryAfterSeconds: retry }),
  };
}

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
