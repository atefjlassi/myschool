'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { guard, HANDLED, INVALID, isFailure } from '@/features/students/action-kit';
import { failureOf, unreachable } from '@/features/students/problem-map';
import { fieldErrorsOf, uuid, version } from '@/features/students/schemas';
import { apiFor } from '@/lib/api/client';
import { todayInTunis } from '@/lib/dates';
import type {
  ActionFailure,
  ActionResult,
  GridClick,
  PaymentMethod,
  PossibleDuplicate,
  RecordResult,
} from './types';
import { METHODS, REJECTION_REASONS } from './types';

/**
 * Server Actions on money (F-105): record, cancel, cheques, credit, refunds. Session, organization
 * of the form, zod, then the API, which decides on roles, scope and amounts. Names, amounts, cheque
 * numbers and reasons are never logged (AC-59).
 */
const money = z.string().regex(/^\d{1,9}\.\d{3}$/, { error: 'validation.invalid' });
const total = z.string().regex(/^\d{1,12}\.\d{3}$/, { error: 'validation.invalid' });
const reason = z
  .string()
  .trim()
  .min(1, { error: 'validation.required' })
  .max(200, { error: 'validation.tooLong' });
const day = z.iso.date({ error: 'validation.required' });
/** The day in Tunisia: the clock of the browser does not decide. */
const pastDay = day.refine((d) => d <= todayInTunis(), { error: 'validation.invalid' });
const optional = (max: number) =>
  z.string().trim().max(max, { error: 'validation.tooLong' }).nullish();

/** Runs one call: guard, validation, API, revalidation. */
async function act<T extends z.ZodType, R>(
  operation: string,
  schema: T,
  input: { tenantId: string } & z.input<T>,
  send: (
    api: ReturnType<typeof apiFor>,
    body: z.output<T>,
  ) => Promise<{ data?: R; error?: unknown; response: Response }>,
  /** False: the answer has the new state, and the page asks again later (F-106 AC-61). */
  revalidate = true,
): Promise<{ ok: true; data: R } | ActionFailure> {
  const session = await guard(input?.tenantId);
  if (isFailure(session)) return session;
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors = fieldErrorsOf(parsed.error);
    // A broken id is not something the user typed.
    return Object.keys(fieldErrors).length > 0 ? { ok: false, fieldErrors } : INVALID;
  }
  try {
    const { data, error, response } = await send(apiFor(session, HANDLED), parsed.data);
    if (!response.ok) {
      const { ok, code, fieldErrors } = failureOf(response, error);
      const duplicate = (error as { duplicate?: PossibleDuplicate } | null)?.duplicate;
      return { ok, code, fieldErrors, ...(duplicate && { duplicate }) };
    }
    if (revalidate) {
      for (const page of ['payments', 'families', 'students']) {
        revalidatePath(`/[locale]/${page}`, 'layout');
      }
    }
    return { ok: true, data: data as R };
  } catch (e) {
    return unreachable(e, operation);
  }
}

const done = (result: { ok: true } | ActionFailure): ActionResult =>
  result.ok ? { ok: true } : result;

// ------------------------------------------------------------------ record (AC-1…AC-15)

/** What each method needs (AC-4, AC-5); the API checks it again. */
const NEEDS = {
  CASH: [],
  CHEQUE: ['bank', 'number', 'date'],
  BILL_OF_EXCHANGE: ['date'],
  TRANSFER: ['number', 'date'],
} as const satisfies Record<PaymentMethod, readonly string[]>;
const means = z
  .object({
    method: z.enum(METHODS),
    amount: money,
    bank: optional(100),
    number: optional(50),
    date: day.nullish(),
    holderName: optional(200),
  })
  .superRefine((m, ctx) => {
    for (const field of NEEDS[m.method]) {
      if (!m[field]) {
        ctx.addIssue({ code: 'custom', message: 'validation.required', path: [field] });
      }
    }
  });
const sharing = z.array(z.object({ installmentId: uuid, amount: money, left: money })).max(400);

const recordInput = z.object({
  establishmentId: uuid,
  idempotencyKey: uuid,
  familyId: uuid,
  payerGuardianId: uuid,
  paymentDate: pastDay,
  means: z.array(means).min(1).max(20),
  sharing,
  confirmPossibleDuplicate: z.boolean(),
});
export type RecordInput = { tenantId: string } & z.input<typeof recordInput>;

/** The key of the form travels with every retry: one payment, whatever the network does (AC-13). */
export async function recordPayment(input: RecordInput): Promise<RecordResult> {
  const result = await act(
    'Record payment',
    recordInput,
    input,
    (api, { establishmentId, ...body }) =>
      api.POST('/api/v1/establishments/{establishmentId}/payments', {
        params: { path: { establishmentId } },
        body,
      }),
  );
  if (!result.ok) return result;
  const { academicYearLabel, number } = result.data.receipt;
  return { ok: true, paymentId: result.data.id, receipt: { academicYearLabel, number } };
}

// ------------------------------------------------------------------ cancel (AC-37…AC-39)

const cancelInput = z.object({ establishmentId: uuid, paymentId: uuid, version, reason });

export async function cancelPayment(
  input: { tenantId: string } & z.input<typeof cancelInput>,
): Promise<ActionResult> {
  return done(
    await act('Cancel payment', cancelInput, input, (api, { version, reason, ...path }) =>
      api.POST('/api/v1/establishments/{establishmentId}/payments/{paymentId}/cancel', {
        params: { path },
        body: { version, reason },
      }),
    ),
  );
}

// ------------------------------------------------------------------ cheques and traites (AC-18…AC-22)

const meansRef = { establishmentId: uuid, paymentId: uuid, paymentMeansId: uuid, version };
const clearInput = z.object({ ...meansRef, date: pastDay });

export async function clearMeans(
  input: { tenantId: string } & z.input<typeof clearInput>,
): Promise<ActionResult> {
  return done(
    await act('Clear cheque', clearInput, input, (api, { version, date, ...path }) =>
      api.POST(
        '/api/v1/establishments/{establishmentId}/payments/{paymentId}/means/{paymentMeansId}/clear',
        { params: { path }, body: { version, date } },
      ),
    ),
  );
}

const rejectInput = z.object({
  ...meansRef,
  date: pastDay,
  reason: z.enum(REJECTION_REASONS, { error: 'validation.required' }),
});

export async function rejectMeans(
  input: { tenantId: string } & z.input<typeof rejectInput>,
): Promise<ActionResult> {
  return done(
    await act('Reject cheque', rejectInput, input, (api, { version, date, reason, ...path }) =>
      api.POST(
        '/api/v1/establishments/{establishmentId}/payments/{paymentId}/means/{paymentMeansId}/reject',
        { params: { path }, body: { version, date, reason } },
      ),
    ),
  );
}

const returnInput = z.object({ ...meansRef, date: pastDay, reason });

export async function returnMeans(
  input: { tenantId: string } & z.input<typeof returnInput>,
): Promise<ActionResult> {
  return done(
    await act('Return cheque', returnInput, input, (api, { version, date, reason, ...path }) =>
      api.POST(
        '/api/v1/establishments/{establishmentId}/payments/{paymentId}/means/{paymentMeansId}/return',
        { params: { path }, body: { version, date, reason } },
      ),
    ),
  );
}

const putBackInput = z.object(meansRef);

export async function putBackMeans(
  input: { tenantId: string } & z.input<typeof putBackInput>,
): Promise<ActionResult> {
  return done(
    await act('Put cheque back', putBackInput, input, (api, { version, ...path }) =>
      api.POST(
        '/api/v1/establishments/{establishmentId}/payments/{paymentId}/means/{paymentMeansId}/put-back',
        { params: { path }, body: { version } },
      ),
    ),
  );
}

// ------------------------------------------------------------------ credit and refunds (AC-24…AC-27)

const spendCreditInput = z.object({
  establishmentId: uuid,
  familyId: uuid,
  idempotencyKey: uuid,
  sharing: sharing.min(1),
});

export async function spendCredit(
  input: { tenantId: string } & z.input<typeof spendCreditInput>,
): Promise<ActionResult> {
  return done(
    await act(
      'Use credit',
      spendCreditInput,
      input,
      (api, { establishmentId, familyId, ...body }) =>
        api.POST(
          '/api/v1/establishments/{establishmentId}/family-accounts/{familyId}/credit-uses',
          {
            params: { path: { establishmentId, familyId } },
            body,
          },
        ),
    ),
  );
}

const undoInput = z.object({ establishmentId: uuid, creditUseId: uuid });

export async function undoCreditUse(
  input: { tenantId: string } & z.input<typeof undoInput>,
): Promise<ActionResult> {
  return done(
    await act('Undo use of credit', undoInput, input, (api, path) =>
      api.POST('/api/v1/establishments/{establishmentId}/credit-uses/{creditUseId}/undo', {
        params: { path },
      }),
    ),
  );
}

const refundInput = z.object({
  establishmentId: uuid,
  familyId: uuid,
  idempotencyKey: uuid,
  amount: total,
  method: z.enum(['CASH', 'CHEQUE', 'TRANSFER']),
  refundDate: pastDay,
  reason,
});

export async function recordRefund(
  input: { tenantId: string } & z.input<typeof refundInput>,
): Promise<ActionResult> {
  return done(
    await act('Record refund', refundInput, input, (api, { establishmentId, familyId, ...body }) =>
      api.POST('/api/v1/establishments/{establishmentId}/family-accounts/{familyId}/refunds', {
        params: { path: { establishmentId, familyId } },
        body,
      }),
    ),
  );
}

const cancelRefundInput = z.object({ establishmentId: uuid, refundId: uuid, version, reason });

export async function cancelRefund(
  input: { tenantId: string } & z.input<typeof cancelRefundInput>,
): Promise<ActionResult> {
  return done(
    await act('Cancel refund', cancelRefundInput, input, (api, { version, reason, ...path }) =>
      api.POST('/api/v1/establishments/{establishmentId}/refunds/{refundId}/cancel', {
        params: { path },
        body: { version, reason },
      }),
    ),
  );
}

// ------------------------------------------------------------------ payment table (F-106 AC-47…AC-56)

const clickInput = z.object({
  establishmentId: uuid,
  academicYearId: uuid,
  studentId: uuid,
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  idempotencyKey: uuid,
  left: total,
  paymentDate: pastDay,
});
export type ClickInput = { tenantId: string } & z.input<typeof clickInput>;
export type ClickResult = { ok: true; click: GridClick } | ActionFailure;

/** One click: everything left in the month, in cash. The answer has the new row of the student. */
export async function payMonth(input: ClickInput): Promise<ClickResult> {
  const result = await act(
    'Pay a month',
    clickInput,
    input,
    (api, { idempotencyKey, left, paymentDate, ...path }) =>
      api.POST(
        '/api/v1/establishments/{establishmentId}/academic-years/{academicYearId}/payment-grid/students/{studentId}/months/{month}/payments',
        { params: { path }, body: { idempotencyKey, left, paymentDate } },
      ),
    false,
  );
  return result.ok ? { ok: true, click: result.data } : result;
}

/** One's own click, for a few minutes (AC-52). */
export async function undoClick(
  input: { tenantId: string } & z.input<typeof cancelInput>,
): Promise<ActionResult> {
  return done(
    await act('Undo a click', cancelInput, input, (api, { version, reason, ...path }) =>
      api.POST('/api/v1/establishments/{establishmentId}/payments/{paymentId}/undo', {
        params: { path },
        body: { version, reason },
      }),
    ),
  );
}

// ------------------------------------------------------------------ several cheques (F-106 AC-21…AC-25)

const chequesInput = z.object({
  establishmentId: uuid,
  cheques: z
    .array(z.object({ id: uuid, version }))
    .min(1)
    .max(100),
});
const datedChequesInput = chequesInput.extend({ date: pastDay });

export async function depositCheques(
  input: { tenantId: string } & z.input<typeof datedChequesInput>,
): Promise<ActionResult> {
  return done(
    await act('Deposit cheques', datedChequesInput, input, (api, { establishmentId, ...body }) =>
      api.POST('/api/v1/establishments/{establishmentId}/cheque-deposits', {
        params: { path: { establishmentId } },
        body,
      }),
    ),
  );
}

export async function undoDeposits(
  input: { tenantId: string } & z.input<typeof chequesInput>,
): Promise<ActionResult> {
  return done(
    await act('Undo deposits', chequesInput, input, (api, { establishmentId, ...body }) =>
      api.POST('/api/v1/establishments/{establishmentId}/cheque-deposits/undo', {
        params: { path: { establishmentId } },
        body,
      }),
    ),
  );
}

export async function clearCheques(
  input: { tenantId: string } & z.input<typeof datedChequesInput>,
): Promise<ActionResult> {
  return done(
    await act('Clear cheques', datedChequesInput, input, (api, { establishmentId, ...body }) =>
      api.POST('/api/v1/establishments/{establishmentId}/cheque-clearings', {
        params: { path: { establishmentId } },
        body,
      }),
    ),
  );
}
