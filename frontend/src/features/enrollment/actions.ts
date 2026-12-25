'use server';

import { z } from 'zod';
import {
  call,
  guard,
  HANDLED,
  INVALID,
  isFailure,
  revalidate,
} from '@/features/students/action-kit';
import { PAID_CHOICES, type PaidInstallmentsChoice } from '@/features/fees/types';
import { fieldErrorsOf, uuid, version } from '@/features/students/schemas';
import type { ActionResult } from '@/features/students/types';
import { apiFor } from '@/lib/api/client';
import { isPlainDate } from '@/lib/dates';
import { MAX_CANDIDATES } from './types';

/**
 * Server Actions of F-103: enroll a student, change the level or class with a date, cancel, and put
 * several students in a class. Same rules as the student actions (session, organization of the form,
 * zod, API); the API decides. `confirmOverCapacity` is sent when the user saw the warning of AC-6.
 */
const placement = {
  offeredLevelId: z.guid({ error: 'validation.required' }),
  schoolClassId: z
    .union([z.literal(''), z.guid()])
    .optional()
    .transform((v) => v || null),
  fromDate: z
    .string()
    .optional()
    .refine((v) => !v || isPlainDate(v), { error: 'validation.invalid' })
    .transform((v) => v || undefined),
  confirmOverCapacity: z.boolean().optional().default(false),
};

export type PlacementForm = {
  offeredLevelId: string;
  /** Empty = without a class. */
  schoolClassId: string;
  fromDate?: string;
  confirmOverCapacity?: boolean;
};

/** From a class page, the user stays there: no page to open next. */
type StudentRef = { tenantId: string; studentId: string; stay?: boolean };

const next = (ref: StudentRef, done: string) =>
  ref.stay ? {} : { next: `/students/${ref.studentId}?done=${done}` };

export async function enrollStudent(
  input: StudentRef & PlacementForm & { academicYearId: string },
): Promise<ActionResult> {
  const session = await guard(input?.tenantId);
  if (isFailure(session)) return session;
  const studentId = uuid.safeParse(input.studentId);
  if (!studentId.success) return INVALID;
  const parsed = z.object({ academicYearId: uuid, ...placement }).safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrorsOf(parsed.error) };
  const result = await call('Enroll student', () =>
    apiFor(session, HANDLED).POST('/api/v1/students/{studentId}/enrollments', {
      params: { path: { studentId: studentId.data } },
      body: parsed.data,
    }),
  );
  if (!result.ok) return result;
  revalidate();
  return { ok: true, ...next(input, 'enrolled') };
}

export async function changeClass(
  input: StudentRef &
    PlacementForm & {
      enrollmentId: string;
      version: number;
      /** First month at the price of the new level (F-104 AC-34), OWNER and DIRECTOR. */
      feesFromMonth?: string | null;
      /** Fees charged once to add or correct (F-104 AC-33), OWNER and DIRECTOR. */
      onceFeeIds?: string[];
      /** Later months already paid (F-105 AC-30), OWNER and DIRECTOR. */
      paidInstallmentsChoice?: PaidInstallmentsChoice;
    },
): Promise<ActionResult> {
  const session = await guard(input?.tenantId);
  if (isFailure(session)) return session;
  const studentId = uuid.safeParse(input.studentId);
  const enrollmentId = uuid.safeParse(input.enrollmentId);
  if (!studentId.success || !enrollmentId.success) return INVALID;
  const parsed = z
    .object({
      version,
      ...placement,
      feesFromMonth: z
        .string()
        .regex(/^\d{4}-(0[1-9]|1[0-2])$/, { error: 'fee.monthInvalid' })
        .nullish()
        .transform((v) => v || undefined),
      onceFeeIds: z
        .array(uuid)
        .max(40)
        .optional()
        .transform((v) => (v?.length ? v : undefined)),
      paidInstallmentsChoice: z.enum(PAID_CHOICES).optional(),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrorsOf(parsed.error) };
  const result = await call('Change class', () =>
    apiFor(session, HANDLED).POST(
      '/api/v1/students/{studentId}/enrollments/{enrollmentId}/placements',
      {
        params: { path: { studentId: studentId.data, enrollmentId: enrollmentId.data } },
        body: parsed.data,
      },
    ),
  );
  if (!result.ok) return result;
  revalidate();
  return { ok: true, ...next(input, 'classChanged') };
}

export async function cancelEnrollment(
  input: StudentRef & { enrollmentId: string; version: number },
): Promise<ActionResult> {
  const session = await guard(input?.tenantId);
  if (isFailure(session)) return session;
  const studentId = uuid.safeParse(input.studentId);
  const enrollmentId = uuid.safeParse(input.enrollmentId);
  const v = version.safeParse(input.version);
  if (!studentId.success || !enrollmentId.success || !v.success) return INVALID;
  const result = await call('Cancel enrollment', () =>
    apiFor(session, HANDLED).DELETE('/api/v1/students/{studentId}/enrollments/{enrollmentId}', {
      params: {
        path: { studentId: studentId.data, enrollmentId: enrollmentId.data },
        query: { version: v.data },
      },
    }),
  );
  if (!result.ok) return result;
  revalidate();
  return { ok: true, ...next(input, 'enrollmentCancelled') };
}

export async function addStudentsToClass(input: {
  tenantId: string;
  establishmentId: string;
  academicYearId: string;
  schoolClassId: string;
  studentIds: string[];
  fromDate?: string;
  confirmOverCapacity?: boolean;
}): Promise<ActionResult> {
  const session = await guard(input?.tenantId);
  if (isFailure(session)) return session;
  const path = z
    .object({ establishmentId: uuid, academicYearId: uuid, schoolClassId: uuid })
    .safeParse(input);
  if (!path.success) return INVALID;
  const parsed = z
    .object({
      studentIds: z.array(uuid).min(1, { error: 'validation.required' }).max(MAX_CANDIDATES),
      fromDate: placement.fromDate,
      confirmOverCapacity: placement.confirmOverCapacity,
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrorsOf(parsed.error) };
  const result = await call('Add students to class', () =>
    apiFor(session, HANDLED).POST(
      '/api/v1/establishments/{establishmentId}/academic-years/{academicYearId}/school-classes/{schoolClassId}/students',
      { params: { path: path.data }, body: parsed.data },
    ),
  );
  if (!result.ok) return result;
  revalidate();
  return { ok: true };
}
