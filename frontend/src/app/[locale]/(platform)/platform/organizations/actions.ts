'use server';

import { revalidatePath } from 'next/cache';
import { redirect, unstable_rethrow } from 'next/navigation';
import type {
  ActionError,
  ButtonActionResult,
  InviteFormState,
  OrganizationFormState,
} from '@/features/platform/action-state';
import { requirePlatformAdmin } from '@/features/platform/data';
import { CONSOLE_ORGANIZATIONS } from '@/features/platform/paths';
import {
  changedFields,
  formStrings,
  invitationCreateSchema,
  invitationRefSchema,
  ORGANIZATION_FIELDS,
  organizationCreateSchema,
  organizationEditSchema,
  statusChangeSchema,
  versionSchema,
  zodFieldErrors,
} from '@/features/platform/schemas';
import type { IssuedInvitation } from '@/features/platform/types';
import { apiFor } from '@/lib/api/client';
import { fieldErrorsOf, isProblemDetail, toErrorCode } from '@/lib/api/problem';
import type { components } from '@/lib/api/schema';

/** Platform console Server Actions (F-004 §10.1). The console is French-only: paths pin `/fr`. */
const CONSOLE = CONSOLE_ORGANIZATIONS;

/**
 * About the invited email, nothing stored or sent; a field-level message: the account belongs to another
 * organization (ADR-0013, F-006 AC-8) or is already a member of this one (F-004 AC-22).
 */
const EMAIL_REFUSED: readonly string[] = [
  'invitation.accountInOtherOrganization',
  'invitation.alreadyMember',
];

function problemResult(
  response: Response,
  error: unknown,
): Required<Pick<ActionError, 'code'>> & ActionError {
  const fieldErrors = fieldErrorsOf(error);
  return {
    code: isProblemDetail(error)
      ? toErrorCode(error.code)
      : response.status >= 500
        ? 'server.error'
        : 'unknown',
    ...(Object.keys(fieldErrors).length > 0 ? { fieldErrors } : {}),
  };
}

/** Network failure towards the backend (redirects from the API client are rethrown). */
function unreachable(e: unknown, operation: string): { code: string } {
  unstable_rethrow(e);
  console.error(`${operation} failed`, e instanceof Error ? e.message : e);
  return { code: 'server.error' };
}

type Issued = components['schemas']['InvitationIssued'];

function issuedOf(data: Issued): IssuedInvitation {
  return {
    invitationUrl: data.invitationUrl,
    emailDelivery: data.emailDelivery,
    email: data.invitation.email,
  };
}

/** AC-1: create (status TRIAL, generated slug), then open its detail page. */
export async function createOrganization(
  _prev: OrganizationFormState,
  formData: FormData,
): Promise<OrganizationFormState> {
  const session = await requirePlatformAdmin();
  const values = formStrings(formData, ORGANIZATION_FIELDS);
  const parsed = organizationCreateSchema.safeParse(values);
  if (!parsed.success) return { values, fieldErrors: zodFieldErrors(parsed.error) };

  let id: string;
  try {
    const { data, error, response } = await apiFor(session).POST('/api/v1/platform/organizations', {
      body: parsed.data,
    });
    if (!data) return { values, ...problemResult(response, error) };
    id = data.id;
  } catch (e) {
    return { values, ...unreachable(e, 'Create organization') };
  }
  revalidatePath(CONSOLE);
  redirect(`${CONSOLE}/${id}`);
}

/**
 * Merge PATCH (F-004 §5.1): only the fields changed since the form was rendered, with the
 * optimistic-lock `version` (409 `resource.conflict` when stale).
 */
export async function updateOrganization(
  organizationId: string,
  _prev: OrganizationFormState,
  formData: FormData,
): Promise<OrganizationFormState> {
  const session = await requirePlatformAdmin();
  const fields = formData.has('slug')
    ? [...ORGANIZATION_FIELDS, 'slug' as const]
    : ORGANIZATION_FIELDS;
  const values = formStrings(formData, fields);
  const version = versionSchema.safeParse(formData.get('version'));
  if (
    !version.success ||
    !invitationRefSchema.shape.organizationId.safeParse(organizationId).success
  ) {
    return { values, code: 'request.invalid' };
  }
  const parsed = organizationEditSchema.safeParse(values);
  if (!parsed.success) return { values, fieldErrors: zodFieldErrors(parsed.error) };

  let initial = null;
  try {
    const raw: unknown = JSON.parse(String(formData.get('initial') ?? 'null'));
    const initialParsed = organizationEditSchema.safeParse(raw);
    initial = initialParsed.success ? initialParsed.data : null;
  } catch {
    initial = null; // unknown baseline: send every field
  }
  const patch = changedFields(parsed.data, initial);
  const detail = `${CONSOLE}/${organizationId}`;
  if (Object.keys(patch).length === 0) redirect(detail);

  try {
    const { data, error, response } = await apiFor(session).PATCH(
      '/api/v1/platform/organizations/{organizationId}',
      { params: { path: { organizationId } }, body: { version: version.data, ...patch } },
    );
    if (!data) return { values, ...problemResult(response, error) };
  } catch (e) {
    return { values, ...unreachable(e, 'Update organization') };
  }
  revalidatePath(detail);
  redirect(detail);
}

/** AC-7: status change from `allowedTransitions`; a 409 is returned (the page then refreshes). */
export async function changeOrganizationStatus(input: {
  organizationId: string;
  status: string;
  version: number;
}): Promise<ButtonActionResult> {
  const session = await requirePlatformAdmin();
  const parsed = statusChangeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: 'request.invalid' };
  const { organizationId, status, version } = parsed.data;
  try {
    const { data, error, response } = await apiFor(session).POST(
      '/api/v1/platform/organizations/{organizationId}/status',
      { params: { path: { organizationId } }, body: { status, version } },
    );
    revalidatePath(`${CONSOLE}/${organizationId}`);
    if (!data) return { ok: false, code: problemResult(response, error).code };
    return { ok: true };
  } catch (e) {
    return { ok: false, ...unreachable(e, 'Change organization status') };
  }
}

/** AC-2: invite the owner; the one-time link comes back in the state (shown once). */
export async function inviteOwner(
  organizationId: string,
  _prev: InviteFormState,
  formData: FormData,
): Promise<InviteFormState> {
  const session = await requirePlatformAdmin();
  const values = formStrings(formData, ['email', 'language'] as const);
  if (!invitationRefSchema.shape.organizationId.safeParse(organizationId).success) {
    return { values, code: 'request.invalid' };
  }
  const parsed = invitationCreateSchema.safeParse(values);
  if (!parsed.success) return { values, fieldErrors: zodFieldErrors(parsed.error) };
  try {
    const { data, error, response } = await apiFor(session).POST(
      '/api/v1/platform/organizations/{organizationId}/invitations',
      { params: { path: { organizationId } }, body: { ...parsed.data, role: 'OWNER' } },
    );
    if (!data) {
      const problem = problemResult(response, error);
      if (EMAIL_REFUSED.includes(problem.code)) {
        return { values, fieldErrors: { ...problem.fieldErrors, email: problem.code } };
      }
      return { values, ...problem };
    }
    revalidatePath(`${CONSOLE}/${organizationId}`);
    return { issued: issuedOf(data), nonce: Date.now() };
  } catch (e) {
    return { values, ...unreachable(e, 'Create invitation') };
  }
}

/** AC-6: resend = new link (the old one stops working) and a new 7-day validity. */
export async function resendInvitation(input: {
  organizationId: string;
  invitationId: string;
}): Promise<ButtonActionResult> {
  const session = await requirePlatformAdmin();
  const parsed = invitationRefSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: 'request.invalid' };
  try {
    const { data, error, response } = await apiFor(session).POST(
      '/api/v1/platform/organizations/{organizationId}/invitations/{invitationId}/resend',
      { params: { path: parsed.data } },
    );
    revalidatePath(`${CONSOLE}/${parsed.data.organizationId}`);
    if (!data) return { ok: false, code: problemResult(response, error).code };
    return { ok: true, issued: issuedOf(data) };
  } catch (e) {
    return { ok: false, ...unreachable(e, 'Resend invitation') };
  }
}

/** AC-6: revoke a pending invitation. */
export async function revokeInvitation(input: {
  organizationId: string;
  invitationId: string;
}): Promise<ButtonActionResult> {
  const session = await requirePlatformAdmin();
  const parsed = invitationRefSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: 'request.invalid' };
  try {
    const { data, error, response } = await apiFor(session).POST(
      '/api/v1/platform/organizations/{organizationId}/invitations/{invitationId}/revoke',
      { params: { path: parsed.data } },
    );
    revalidatePath(`${CONSOLE}/${parsed.data.organizationId}`);
    if (!data) return { ok: false, code: problemResult(response, error).code };
    return { ok: true };
  } catch (e) {
    return { ok: false, ...unreachable(e, 'Revoke invitation') };
  }
}
