'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { call, guard, HANDLED, INVALID, isFailure } from '@/features/students/action-kit';
import { fieldErrorsOf, uuid, version } from '@/features/students/schemas';
import { apiFor } from '@/lib/api/client';
import { type ActionFailure, type ActionResult, type DecisionResult, PAID_CHOICES } from './types';

/**
 * Server Actions on the fees of students (F-104 part E): subscriptions, discounts, corrections,
 * first month, staff mark, "À vérifier". Session, organization of the form, zod, then the API,
 * which decides on roles and scope. Reasons and amounts are never logged.
 */
const money = z.string().regex(/^\d{1,9}\.\d{3}$/, { error: 'validation.invalid' });
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, { error: 'fee.monthInvalid' });
const reason = z
  .string()
  .trim()
  .min(1, { error: 'validation.required' })
  .max(200, { error: 'validation.tooLong' });

/** Runs one call: guard, validation, API, revalidation. */
async function act<T extends z.ZodType, R>(
  operation: string,
  schema: T,
  input: { tenantId: string } & z.input<T>,
  send: (
    api: ReturnType<typeof apiFor>,
    body: z.output<T>,
  ) => Promise<{ data?: R; error?: unknown; response: Response }>,
): Promise<{ ok: true; data: R } | ActionFailure> {
  const session = await guard(input?.tenantId);
  if (isFailure(session)) return session;
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors = fieldErrorsOf(parsed.error);
    // A broken id is not something the user typed.
    return Object.keys(fieldErrors).length > 0 ? { ok: false, fieldErrors } : INVALID;
  }
  const result = await call(operation, () => send(apiFor(session, HANDLED), parsed.data));
  if (result.ok) {
    for (const page of ['students', 'families', 'services', 'fee-reviews', 'payments']) {
      revalidatePath(`/[locale]/${page}`, 'layout');
    }
  }
  return result;
}

const done = (result: { ok: true } | ActionFailure): ActionResult =>
  result.ok ? { ok: true } : result;

// ------------------------------------------------------------------ subscriptions (AC-18…AC-22)

const subscribeInput = z.object({
  establishmentId: uuid,
  academicYearId: uuid,
  schoolServiceId: uuid,
  studentIds: z.array(uuid).min(1, { error: 'validation.required' }).max(100),
  fromMonth: month,
  toMonth: month.nullable(),
});

export async function subscribe(
  input: { tenantId: string } & z.input<typeof subscribeInput>,
): Promise<ActionResult> {
  return done(
    await act('Add subscriptions', subscribeInput, input, (api, b) =>
      api.POST(
        '/api/v1/establishments/{establishmentId}/academic-years/{academicYearId}/school-services/{schoolServiceId}/subscriptions',
        {
          params: {
            path: {
              establishmentId: b.establishmentId,
              academicYearId: b.academicYearId,
              schoolServiceId: b.schoolServiceId,
            },
          },
          body: { studentIds: b.studentIds, fromMonth: b.fromMonth, toMonth: b.toMonth },
        },
      ),
    ),
  );
}

const endSubscriptionInput = z.object({
  establishmentId: uuid,
  subscriptionId: uuid,
  version,
  lastMonth: month,
  paidInstallmentsChoice: z.enum(PAID_CHOICES).optional(),
});

export async function endSubscription(
  input: { tenantId: string } & z.input<typeof endSubscriptionInput>,
): Promise<ActionResult> {
  return done(
    await act('End subscription', endSubscriptionInput, input, (api, b) =>
      api.POST('/api/v1/establishments/{establishmentId}/subscriptions/{subscriptionId}/end', {
        params: {
          path: { establishmentId: b.establishmentId, subscriptionId: b.subscriptionId },
        },
        body: {
          version: b.version,
          lastMonth: b.lastMonth,
          paidInstallmentsChoice: b.paidInstallmentsChoice,
        },
      }),
    ),
  );
}

const cancelSubscriptionInput = endSubscriptionInput.omit({
  lastMonth: true,
  paidInstallmentsChoice: true,
});

/** Made by mistake: removed with its installments. */
export async function cancelSubscription(
  input: { tenantId: string } & z.input<typeof cancelSubscriptionInput>,
): Promise<ActionResult> {
  return done(
    await act('Cancel subscription', cancelSubscriptionInput, input, (api, b) =>
      api.DELETE('/api/v1/establishments/{establishmentId}/subscriptions/{subscriptionId}', {
        params: {
          path: { establishmentId: b.establishmentId, subscriptionId: b.subscriptionId },
          query: { version: b.version },
        },
      }),
    ),
  );
}

// ------------------------------------------------------------------ discounts (AC-28)

const discountInput = z.object({
  familyId: uuid,
  children: z
    .array(z.object({ studentId: uuid, academicYearId: uuid, feeId: uuid }))
    .min(1)
    .max(20),
  value: z
    .object({ rate: z.string().nullish(), amount: money.nullish() })
    .refine((v) => !v.rate !== !v.amount, { error: 'discount.rateOrAmount' }),
  fromMonth: month,
  toMonth: month.nullable(),
  reason,
});

export async function giveDiscount(
  input: { tenantId: string } & z.input<typeof discountInput>,
): Promise<ActionResult> {
  return done(
    await act('Give individual discount', discountInput, input, (api, { familyId, ...body }) =>
      api.POST('/api/v1/families/{familyId}/individual-discounts', {
        params: { path: { familyId } },
        body,
      }),
    ),
  );
}

const endDiscountInput = z.object({
  establishmentId: uuid,
  studentDiscountId: uuid,
  version,
  lastMonth: month,
});

export async function endDiscount(
  input: { tenantId: string } & z.input<typeof endDiscountInput>,
): Promise<ActionResult> {
  return done(
    await act('End discount', endDiscountInput, input, (api, b) =>
      api.POST(
        '/api/v1/establishments/{establishmentId}/student-discounts/{studentDiscountId}/end',
        {
          params: {
            path: { establishmentId: b.establishmentId, studentDiscountId: b.studentDiscountId },
          },
          body: { version: b.version, lastMonth: b.lastMonth },
        },
      ),
    ),
  );
}

// ------------------------------------------------------------------ amounts (AC-14, AC-40)

const correctionInput = z.object({
  establishmentId: uuid,
  installmentId: uuid,
  version,
  amount: money,
  reason,
});

export async function correctInstallment(
  input: { tenantId: string } & z.input<typeof correctionInput>,
): Promise<ActionResult> {
  return done(
    await act('Correct installment', correctionInput, input, (api, b) =>
      api.POST(
        '/api/v1/establishments/{establishmentId}/installments/{installmentId}/corrections',
        {
          params: { path: { establishmentId: b.establishmentId, installmentId: b.installmentId } },
          body: { version: b.version, amount: b.amount, reason: b.reason },
        },
      ),
    ),
  );
}

const firstMonthInput = z.object({
  establishmentId: uuid,
  academicYearId: uuid,
  studentId: uuid,
  version,
  month,
});

export async function setFirstMonth(
  input: { tenantId: string } & z.input<typeof firstMonthInput>,
): Promise<ActionResult> {
  return done(
    await act('Set first month', firstMonthInput, input, (api, b) =>
      api.PUT(
        '/api/v1/establishments/{establishmentId}/academic-years/{academicYearId}/student-fees/{studentId}/first-month',
        {
          params: {
            path: {
              establishmentId: b.establishmentId,
              academicYearId: b.academicYearId,
              studentId: b.studentId,
            },
          },
          body: { version: b.version, month: b.month },
        },
      ),
    ),
  );
}

// ------------------------------------------------------------------ staff mark (AC-27, AC-30)

const markInput = z.object({ familyId: uuid, fromMonth: month });

export async function markStaff(
  input: { tenantId: string } & z.input<typeof markInput>,
): Promise<ActionResult> {
  return done(
    await act('Mark staff family', markInput, input, (api, b) =>
      api.PUT('/api/v1/families/{familyId}/staff-mark', {
        params: { path: { familyId: b.familyId } },
        body: { fromMonth: b.fromMonth },
      }),
    ),
  );
}

const unmarkInput = z.object({ familyId: uuid, version });

export async function unmarkStaff(
  input: { tenantId: string } & z.input<typeof unmarkInput>,
): Promise<ActionResult> {
  return done(
    await act('Unmark staff family', unmarkInput, input, (api, b) =>
      api.DELETE('/api/v1/families/{familyId}/staff-mark', {
        params: { path: { familyId: b.familyId }, query: { version: b.version } },
      }),
    ),
  );
}

// ------------------------------------------------------------------ "À vérifier" (AC-30, rule 4)

const decisionInput = z.object({
  establishmentId: uuid,
  feeReviewId: uuid,
  version,
  decision: z.enum(['KEEP', 'END', 'APPLY', 'REOPEN']),
  fromMonth: month.nullish(),
});

/** Gives the new version back: "Garder" can be undone. */
export async function decideReview(
  input: { tenantId: string } & z.input<typeof decisionInput>,
): Promise<DecisionResult> {
  const result = await act('Decide fee review', decisionInput, input, (api, b) =>
    api.PUT('/api/v1/establishments/{establishmentId}/fee-reviews/{feeReviewId}/decision', {
      params: { path: { establishmentId: b.establishmentId, feeReviewId: b.feeReviewId } },
      body: { version: b.version, decision: b.decision, fromMonth: b.fromMonth },
    }),
  );
  return result.ok ? { ok: true, version: result.data.version } : result;
}
