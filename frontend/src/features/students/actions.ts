'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { apiFor } from '@/lib/api/client';
import { requireSession } from '@/lib/auth/get-session';
import type { Session } from '@/lib/auth/session';
import { requireStudentsAccess } from './data';
import { failureOf, unreachable } from './problem-map';
import {
  addressText,
  archiveSchema,
  fieldErrorsOf,
  guardianSchema,
  numberingSchema,
  registrationSchema,
  studentSchema,
  studentUpdateSchema,
  uuid,
  version,
  type GuardianValues,
  type RegistrationValues,
  type StudentValues,
} from './schemas';
import type { ActionFailure, ActionResult } from './types';

/**
 * Server Actions of F-102 (spec Design §10.1). Each one: session → tenant check against the
 * form's `tenantId` → zod (UX mirror, field codes by API path) → API → revalidate. The API is the
 * gate for roles and scope; a `403 auth.forbidden` (e.g. role lost) comes back as an alert.
 * Success returns the page to open with a `?done=` status (no flash store).
 */
const INVALID: ActionFailure = { ok: false, code: 'request.invalid' };
const HANDLED = { handledForbiddenCodes: ['auth.forbidden'] } as const;

async function guard(tenantId: unknown): Promise<Session | ActionFailure> {
  const session = await requireSession();
  if (typeof tenantId !== 'string' || session.activeTenantId !== tenantId) {
    return { ok: false, code: 'tenant.changed' };
  }
  return session;
}

const isFailure = (v: unknown): v is ActionFailure =>
  typeof v === 'object' && v !== null && (v as ActionFailure).ok === false;

function revalidate() {
  revalidatePath('/[locale]/students', 'layout');
  revalidatePath('/[locale]/families', 'layout');
}

async function call<T>(
  operation: string,
  run: () => Promise<{ data?: T; error?: unknown; response: Response }>,
): Promise<{ ok: true; data: T } | ActionFailure> {
  try {
    const { data, error, response } = await run();
    if (!response.ok) return failureOf(response, error);
    return { ok: true, data: data as T };
  } catch (e) {
    return unreachable(e, operation);
  }
}

/** Changed fields only (merge PATCH, `null` clears): `initial` is what the form was opened with. */
function changed<T extends Record<string, unknown>>(next: T, initial: Partial<T> | null) {
  const out: Partial<T> = {};
  for (const [key, value] of Object.entries(next) as Array<[keyof T, T[keyof T]]>) {
    if (value === undefined) continue;
    if (!initial || JSON.stringify(initial[key] ?? null) !== JSON.stringify(value ?? null))
      out[key] = value;
  }
  return out;
}

// ------------------------------------------------------------------ registration (AC-1…AC-11)

export async function registerFamily(input: {
  tenantId: string;
  values: RegistrationValues;
  confirmDuplicate?: boolean;
}): Promise<ActionResult> {
  const session = await guard(input?.tenantId);
  if (isFailure(session)) return session;
  const { isLead } = await requireStudentsAccess();
  const parsed = registrationSchema(isLead).safeParse(input.values);
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrorsOf(parsed.error) };
  const result = await call('Register family', () =>
    apiFor(session, HANDLED).POST('/api/v1/families', {
      body: { ...parsed.data, confirmDuplicate: input.confirmDuplicate === true },
    }),
  );
  if (!result.ok) return result;
  revalidate();
  return { ok: true, next: `/students/${result.data.studentId}?done=registered` };
}

export async function addStudentToFamily(input: {
  tenantId: string;
  familyId: string;
  student: StudentValues;
  confirmDuplicate?: boolean;
}): Promise<ActionResult> {
  const session = await guard(input?.tenantId);
  if (isFailure(session)) return session;
  const familyId = uuid.safeParse(input.familyId);
  if (!familyId.success) return INVALID;
  const { isLead } = await requireStudentsAccess();
  const parsed = z.object({ student: studentSchema(isLead) }).safeParse({ student: input.student });
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrorsOf(parsed.error) };
  const result = await call('Add student to family', () =>
    apiFor(session, HANDLED).POST('/api/v1/families/{familyId}/students', {
      params: { path: { familyId: familyId.data } },
      body: { student: parsed.data.student, confirmDuplicate: input.confirmDuplicate === true },
    }),
  );
  if (!result.ok) return result;
  revalidate();
  return { ok: true, next: `/students/${result.data.studentId}?done=registered` };
}

// ------------------------------------------------------------------ student (AC-21…AC-24)

type StudentRef = { tenantId: string; studentId: string; version: number };

async function studentGuard(input: StudentRef) {
  const session = await guard(input?.tenantId);
  if (isFailure(session)) return session;
  const id = uuid.safeParse(input.studentId);
  const v = version.safeParse(input.version);
  if (!id.success || !v.success) return INVALID;
  return { session, studentId: id.data, version: v.data };
}

const detailPath = (id: string, done: string) => `/students/${id}?done=${done}`;

export async function updateStudent(
  input: StudentRef & {
    canEditMatricule: boolean;
    initial: Record<string, string>;
    values: Record<string, string>;
  },
): Promise<ActionResult> {
  const ref = await studentGuard(input);
  if (isFailure(ref)) return ref;
  const schema = studentUpdateSchema(input.canEditMatricule === true);
  const parsed = schema.safeParse(input.values ?? {});
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrorsOf(parsed.error) };
  const initial = schema.safeParse(input.initial ?? {});
  const patch = changed(parsed.data, initial.success ? initial.data : null);
  if (Object.keys(patch).length > 0) {
    const result = await call('Update student', () =>
      apiFor(ref.session, HANDLED).PATCH('/api/v1/students/{studentId}', {
        params: { path: { studentId: ref.studentId } },
        body: { version: ref.version, ...patch },
      }),
    );
    if (!result.ok) return result;
  }
  revalidate();
  return { ok: true, next: detailPath(ref.studentId, 'saved') };
}

export async function archiveStudent(
  input: StudentRef & { archivedOn: string; reason: string },
): Promise<ActionResult> {
  const ref = await studentGuard(input);
  if (isFailure(ref)) return ref;
  const parsed = archiveSchema.safeParse({ archivedOn: input.archivedOn, reason: input.reason });
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrorsOf(parsed.error) };
  const result = await call('Archive student', () =>
    apiFor(ref.session, HANDLED).POST('/api/v1/students/{studentId}/archive', {
      params: { path: { studentId: ref.studentId } },
      body: { version: ref.version, ...parsed.data },
    }),
  );
  if (!result.ok) return result;
  revalidate();
  return { ok: true, next: detailPath(ref.studentId, 'archived') };
}

export async function restoreStudent(input: StudentRef): Promise<ActionResult> {
  const ref = await studentGuard(input);
  if (isFailure(ref)) return ref;
  const result = await call('Restore student', () =>
    apiFor(ref.session, HANDLED).POST('/api/v1/students/{studentId}/restore', {
      params: { path: { studentId: ref.studentId } },
      body: { version: ref.version },
    }),
  );
  if (!result.ok) return result;
  revalidate();
  return { ok: true, next: detailPath(ref.studentId, 'restored') };
}

export async function moveStudent(
  input: StudentRef & { targetFamilyId: string },
): Promise<ActionResult> {
  const ref = await studentGuard(input);
  if (isFailure(ref)) return ref;
  const target = uuid.safeParse(input.targetFamilyId);
  if (!target.success) return { ok: false, fieldErrors: { targetFamilyId: 'validation.required' } };
  const result = await call('Move student', () =>
    apiFor(ref.session, HANDLED).POST('/api/v1/students/{studentId}/move-family', {
      params: { path: { studentId: ref.studentId } },
      body: { version: ref.version, targetFamilyId: target.data },
    }),
  );
  if (!result.ok) return result;
  revalidate();
  return { ok: true, next: detailPath(ref.studentId, 'moved') };
}

export async function changeStudentEstablishment(
  input: StudentRef & { establishmentId: string },
): Promise<ActionResult> {
  const ref = await studentGuard(input);
  if (isFailure(ref)) return ref;
  const est = uuid.safeParse(input.establishmentId);
  if (!est.success) return { ok: false, fieldErrors: { establishmentId: 'validation.required' } };
  const result = await call('Change student establishment', () =>
    apiFor(ref.session, HANDLED).POST('/api/v1/students/{studentId}/change-establishment', {
      params: { path: { studentId: ref.studentId } },
      body: { version: ref.version, establishmentId: est.data },
    }),
  );
  if (!result.ok) return result;
  revalidate();
  return { ok: true, next: detailPath(ref.studentId, 'estChanged') };
}

export async function deleteStudent(input: StudentRef): Promise<ActionResult> {
  const ref = await studentGuard(input);
  if (isFailure(ref)) return ref;
  const result = await call('Delete student', () =>
    apiFor(ref.session, HANDLED).DELETE('/api/v1/students/{studentId}', {
      params: { path: { studentId: ref.studentId }, query: { version: ref.version } },
    }),
  );
  if (!result.ok) return result;
  revalidate();
  return { ok: true, next: '/students?done=deleted' };
}

// ------------------------------------------------------------------ family (AC-13…AC-16, AC-23)

type FamilyRef = { tenantId: string; familyId: string };

async function familyGuard(input: FamilyRef) {
  const session = await guard(input?.tenantId);
  if (isFailure(session)) return session;
  const id = uuid.safeParse(input.familyId);
  if (!id.success) return INVALID;
  return { session, familyId: id.data };
}

const familyPath = (id: string) => `/families/${id}?done=saved`;

export async function updateFamilyAddress(
  input: FamilyRef & { version: number; addressText: string },
): Promise<ActionResult> {
  const ref = await familyGuard(input);
  if (isFailure(ref)) return ref;
  const v = version.safeParse(input.version);
  if (!v.success) return INVALID;
  const parsed = z.object({ addressText }).safeParse({ addressText: input.addressText });
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrorsOf(parsed.error) };
  const result = await call('Update family', () =>
    apiFor(ref.session, HANDLED).PATCH('/api/v1/families/{familyId}', {
      params: { path: { familyId: ref.familyId } },
      body: { version: v.data, addressText: parsed.data.addressText },
    }),
  );
  if (!result.ok) return result;
  revalidate();
  return { ok: true, next: familyPath(ref.familyId) };
}

export async function addGuardian(
  input: FamilyRef & { values: GuardianValues },
): Promise<ActionResult> {
  const ref = await familyGuard(input);
  if (isFailure(ref)) return ref;
  const parsed = guardianSchema(false).safeParse(input.values ?? {});
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrorsOf(parsed.error) };
  const result = await call('Add guardian', () =>
    apiFor(ref.session, HANDLED).POST('/api/v1/families/{familyId}/guardians', {
      params: { path: { familyId: ref.familyId } },
      body: parsed.data,
    }),
  );
  if (!result.ok) return result;
  revalidate();
  return { ok: true, next: familyPath(ref.familyId) };
}

export async function updateGuardian(
  input: FamilyRef & {
    guardianId: string;
    version: number;
    primary: boolean;
    initial: GuardianValues;
    values: GuardianValues;
  },
): Promise<ActionResult> {
  const ref = await familyGuard(input);
  if (isFailure(ref)) return ref;
  const gid = uuid.safeParse(input.guardianId);
  const v = version.safeParse(input.version);
  if (!gid.success || !v.success) return INVALID;
  const schema = guardianSchema(input.primary === true);
  const parsed = schema.safeParse(input.values ?? {});
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrorsOf(parsed.error) };
  const initial = guardianSchema(false).safeParse(input.initial ?? {});
  const patch = changed(parsed.data, initial.success ? initial.data : null);
  if (Object.keys(patch).length > 0) {
    const result = await call('Update guardian', () =>
      apiFor(ref.session, HANDLED).PATCH('/api/v1/families/{familyId}/guardians/{guardianId}', {
        params: { path: { familyId: ref.familyId, guardianId: gid.data } },
        body: { version: v.data, ...patch },
      }),
    );
    if (!result.ok) return result;
  }
  revalidate();
  return { ok: true, next: familyPath(ref.familyId) };
}

export async function setPrimaryGuardian(
  input: FamilyRef & { guardianId: string; version: number },
): Promise<ActionResult> {
  const ref = await familyGuard(input);
  if (isFailure(ref)) return ref;
  const gid = uuid.safeParse(input.guardianId);
  const v = version.safeParse(input.version);
  if (!gid.success || !v.success) return INVALID;
  const result = await call('Set primary guardian', () =>
    apiFor(ref.session, HANDLED).PUT('/api/v1/families/{familyId}/primary-guardian', {
      params: { path: { familyId: ref.familyId } },
      body: { version: v.data, guardianId: gid.data },
    }),
  );
  if (!result.ok) return result;
  revalidate();
  return { ok: true, next: familyPath(ref.familyId) };
}

export async function removeGuardian(
  input: FamilyRef & { guardianId: string; version: number },
): Promise<ActionResult> {
  const ref = await familyGuard(input);
  if (isFailure(ref)) return ref;
  const gid = uuid.safeParse(input.guardianId);
  const v = version.safeParse(input.version);
  if (!gid.success || !v.success) return INVALID;
  const result = await call('Remove guardian', () =>
    apiFor(ref.session, HANDLED).DELETE('/api/v1/families/{familyId}/guardians/{guardianId}', {
      params: {
        path: { familyId: ref.familyId, guardianId: gid.data },
        query: { version: v.data },
      },
    }),
  );
  if (!result.ok) return result;
  revalidate();
  return { ok: true, next: familyPath(ref.familyId) };
}

export async function deleteFamily(input: FamilyRef & { version: number }): Promise<ActionResult> {
  const ref = await familyGuard(input);
  if (isFailure(ref)) return ref;
  const v = version.safeParse(input.version);
  if (!v.success) return INVALID;
  const result = await call('Delete family', () =>
    apiFor(ref.session, HANDLED).DELETE('/api/v1/families/{familyId}', {
      params: { path: { familyId: ref.familyId }, query: { version: v.data } },
    }),
  );
  if (!result.ok) return result;
  revalidate();
  return { ok: true, next: '/families?done=deleted' };
}

// ------------------------------------------------------------------ matricules (AC-27)

export async function updateStudentNumbering(input: {
  tenantId: string;
  version: number;
  prefix: string;
  width: number;
}): Promise<ActionResult> {
  const session = await guard(input?.tenantId);
  if (isFailure(session)) return session;
  const v = version.safeParse(input.version);
  if (!v.success) return INVALID;
  const parsed = numberingSchema.safeParse({ prefix: input.prefix ?? '', width: input.width });
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrorsOf(parsed.error) };
  const result = await call('Update student numbering', () =>
    apiFor(session, HANDLED).PUT('/api/v1/student-numbering', {
      body: { version: v.data, ...parsed.data },
    }),
  );
  if (!result.ok) return result;
  revalidatePath('/[locale]/settings', 'layout');
  return { ok: true };
}
