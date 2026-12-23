'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { call, guard, HANDLED, INVALID, isFailure } from '@/features/students/action-kit';
import { fieldErrorsOf, uuid, version } from '@/features/students/schemas';
import { apiFor } from '@/lib/api/client';
import type { Session } from '@/lib/auth/session';
import { isPlainDate } from '@/lib/dates';
import { planHref } from './plan';
import type { ActionFailure, ActionResult, PlanRef, PreviewResult } from './types';

/**
 * Server Actions of the fee plan (F-104, OWNER and DIRECTOR). Same rules as the student actions:
 * session, organization of the form, zod, then the API, which decides.
 */
const money = z.string().regex(/^\d{1,9}\.\d{3}$/, { error: 'validation.invalid' });
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, { error: 'fee.monthInvalid' });
const discount = z
  .object({ rate: z.string().nullish(), amount: money.nullish() })
  .refine((v) => !v.rate !== !v.amount, { error: 'discount.rateOrAmount' });

const feeInput = z.object({
  kind: z.enum(['TUITION', 'REGISTRATION', 'SERVICE', 'OTHER']),
  schoolServiceId: uuid.nullish(),
  nameFr: z.string().trim().min(1, { error: 'validation.required' }).max(100),
  nameAr: z
    .string()
    .trim()
    .max(100)
    .nullish()
    .transform((v) => v || null),
  rhythm: z.enum(['ONCE', 'TERM', 'MONTH']),
  periods: z
    .array(
      z.object({
        key: z.string().max(7),
        dueDate: z
          .string()
          .nullish()
          .refine((v) => !v || isPlainDate(v), { error: 'validation.invalid' })
          .transform((v) => v || null),
      }),
    )
    .min(1, { error: 'validation.required' })
    .max(14),
  prices: z.array(z.object({ offeredLevelId: uuid, amount: money })).max(60),
});

const rulesInput = z.object({
  sibling: z.array(discount.and(z.object({ childRank: z.number().int().min(2).max(4) }))).max(3),
  staff: discount.nullish(),
  siblingFeeIds: z.array(uuid).max(40),
  staffFeeIds: z.array(uuid).max(40),
});

const path = z.object({ establishmentId: uuid, academicYearId: uuid });
type Path = z.infer<typeof path>;

/** Session, plan and body of an action, or why it stops here. */
async function open<T extends z.ZodType>(
  ref: PlanRef,
  schema: T,
  input: unknown,
): Promise<{ session: Session; path: Path; body: z.output<T> } | ActionFailure> {
  const session = await guard(ref?.tenantId);
  if (isFailure(session)) return session;
  const where = path.safeParse(ref);
  if (!where.success) return INVALID;
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrorsOf(parsed.error) };
  return { session, path: where.data, body: parsed.data };
}

function revalidate() {
  revalidatePath('/[locale]/fee-plan', 'layout');
  revalidatePath('/[locale]/students', 'layout');
  revalidatePath('/[locale]/families', 'layout');
}

const BASE = '/api/v1/establishments/{establishmentId}/academic-years/{academicYearId}/fee-plan';

/** AC-1, AC-8: a draft, empty prices or copied. */
export async function createPlan(
  ref: PlanRef,
  copyFrom: { establishmentId: string; academicYearId: string } | null,
): Promise<ActionResult> {
  const ready = await open(ref, z.object({ copyFrom: path.nullable() }), { copyFrom });
  if ('ok' in ready) return ready;
  const result = await call('Create fee plan', () =>
    apiFor(ready.session, HANDLED).POST(BASE, { params: { path: ready.path }, body: ready.body }),
  );
  if (!result.ok) return result;
  revalidate();
  return { ok: true, notCopied: result.data.notCopied };
}

const dates = z.object({
  version,
  billingStartMonth: month.optional(),
  dueDay: z
    .number({ error: 'validation.invalid' })
    .int({ error: 'validation.invalid' })
    .min(1, { error: 'validation.invalid' })
    .max(28, { error: 'validation.invalid' }),
});

export async function updateDates(
  ref: PlanRef,
  input: z.input<typeof dates>,
): Promise<ActionResult> {
  const ready = await open(ref, dates, input);
  if ('ok' in ready) return ready;
  const result = await call('Update fee plan', () =>
    apiFor(ready.session, HANDLED).PATCH(BASE, { params: { path: ready.path }, body: ready.body }),
  );
  if (!result.ok) return result;
  revalidate();
  return { ok: true };
}

const saveInput = z.object({
  version,
  feeId: uuid.nullable(),
  fee: feeInput,
  fromMonth: month.nullable(),
});

/** Adds a fee, or replaces one; `fromMonth` in an active plan (AC-10, AC-11). */
export async function saveFee(
  ref: PlanRef,
  input: z.input<typeof saveInput>,
): Promise<ActionResult> {
  const ready = await open(ref, saveInput, input);
  if ('ok' in ready) return ready;
  const { feeId, ...body } = ready.body;
  const api = apiFor(ready.session, HANDLED);
  const result = await call('Save fee', async () =>
    feeId
      ? api.PUT(`${BASE}/fees/{feeId}`, { params: { path: { ...ready.path, feeId } }, body })
      : api.POST(`${BASE}/fees`, { params: { path: ready.path }, body }),
  );
  if (!result.ok) return result;
  revalidate();
  return { ok: true };
}

export async function deleteFee(
  ref: PlanRef,
  input: { feeId: string; version: number },
): Promise<ActionResult> {
  const ready = await open(ref, z.object({ feeId: uuid, version }), input);
  if ('ok' in ready) return ready;
  const { feeId, version: v } = ready.body;
  const result = await call('Delete fee', () =>
    apiFor(ready.session, HANDLED).DELETE(`${BASE}/fees/{feeId}`, {
      params: { path: { ...ready.path, feeId }, query: { version: v } },
    }),
  );
  if (!result.ok) return result;
  revalidate();
  return { ok: true };
}

export async function stopFee(
  ref: PlanRef,
  input: { feeId: string; version: number; fromMonth: string },
): Promise<ActionResult> {
  const ready = await open(ref, z.object({ feeId: uuid, version, fromMonth: month }), input);
  if ('ok' in ready) return ready;
  const { feeId, ...body } = ready.body;
  const result = await call('Stop fee', () =>
    apiFor(ready.session, HANDLED).POST(`${BASE}/fees/{feeId}/stop`, {
      params: { path: { ...ready.path, feeId } },
      body,
    }),
  );
  if (!result.ok) return result;
  revalidate();
  return { ok: true };
}

const rulesRequest = z.object({ version, rules: rulesInput, fromMonth: month.nullable() });

/** AC-24, AC-27. */
export async function saveRules(
  ref: PlanRef,
  input: z.input<typeof rulesRequest>,
): Promise<ActionResult> {
  const ready = await open(ref, rulesRequest, input);
  if ('ok' in ready) return ready;
  const result = await call('Save discount rules', () =>
    apiFor(ready.session, HANDLED).PUT(`${BASE}/discount-rules`, {
      params: { path: ready.path },
      body: ready.body,
    }),
  );
  if (!result.ok) return result;
  revalidate();
  return { ok: true };
}

const previewInput = z.object({
  fromMonth: month,
  feeId: uuid.nullish(),
  fee: feeInput.nullish(),
  discountRules: rulesInput.nullish(),
  stopFeeId: uuid.nullish(),
});
export type ChangePreview = z.input<typeof previewInput>;

/** AC-10: the effect on every student; changes nothing, so nothing is revalidated. */
export async function previewChange(ref: PlanRef, input: ChangePreview): Promise<PreviewResult> {
  const ready = await open(ref, previewInput, input);
  if ('ok' in ready) return ready;
  const result = await call('Preview fee plan change', () =>
    apiFor(ready.session, HANDLED).POST(`${BASE}/change-previews`, {
      params: { path: ready.path },
      body: ready.body,
    }),
  );
  return result.ok ? { ok: true, effect: result.data } : result;
}

const activation = z.object({
  version,
  lateStudents: z.enum(['BILLING_START', 'ENROLLMENT_MONTH']),
  firstMonths: z.array(z.object({ studentId: uuid, month })).max(3000),
  /** Shown on the next page. */
  students: z.number().int().min(0),
});

/** AC-7, AC-13. */
export async function activatePlan(
  ref: PlanRef,
  input: z.input<typeof activation>,
): Promise<ActionResult> {
  const ready = await open(ref, activation, input);
  if ('ok' in ready) return ready;
  const { students, ...body } = ready.body;
  const result = await call('Activate fee plan', () =>
    apiFor(ready.session, HANDLED).POST(`${BASE}/activate`, {
      params: { path: ready.path },
      body,
    }),
  );
  if (!result.ok) return result;
  revalidate();
  return { ok: true, next: planHref(ready.path, '/activate', `&done=${students}`) };
}
