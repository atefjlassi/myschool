import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { type EffectAnswer, PAID_CHOICES } from '@/features/fees/types';
import { bffBody, bffContext, bffFailure, bffJson, bffProblem } from '@/features/students/bff';
import { uuid } from '@/features/students/schemas';
import { fieldErrorsOf } from '@/lib/api/problem';

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

const schema = z.object({
  establishmentId: uuid,
  academicYearId: uuid,
  studentId: uuid,
  request: z.object({
    action: z.enum([
      'CHANGE_LEVEL',
      'ARCHIVE',
      'CHANGE_ESTABLISHMENT',
      'CANCEL_ENROLLMENT',
      'SUBSCRIBE',
      'END_SUBSCRIPTION',
      'INDIVIDUAL_DISCOUNT',
      'CORRECT',
      'FIRST_MONTH',
      'END_DISCOUNT',
    ]),
    date: z.iso.date().optional(),
    offeredLevelId: uuid.optional(),
    onceFeeIds: z.array(uuid).max(40).optional(),
    fromMonth: month.optional(),
    toMonth: month.optional(),
    establishmentId: uuid.optional(),
    schoolServiceId: uuid.optional(),
    subscriptionId: uuid.optional(),
    feeId: uuid.optional(),
    installmentId: uuid.optional(),
    studentDiscountId: uuid.optional(),
    value: z.object({ rate: z.string().optional(), amount: z.string().optional() }).optional(),
    amount: z.string().optional(),
    paidInstallmentsChoice: z.enum(PAID_CHOICES).optional(),
  }),
});

/**
 * POST /bff/fee-effects: what an action would do to the fees of a student (F-104 AC-32, AC-37,
 * AC-39), asked while the dialog is open. Changes nothing. No fees there → `{ effect: null }`; a
 * field the API refuses (a month before the first one billed…) → its code in `invalid`.
 */
export async function POST(request: NextRequest) {
  const ctx = await bffContext(request);
  if (!('session' in ctx)) return ctx;
  const parsed = schema.safeParse(await bffBody(request));
  if (!parsed.success) return ctx.finish(bffProblem(400, 'request.invalid'));
  const { request: body, ...path } = parsed.data;
  try {
    const { data, error, response } = await ctx.api.POST(
      '/api/v1/establishments/{establishmentId}/academic-years/{academicYearId}/student-fees/{studentId}/effects',
      { params: { path }, body },
    );
    if (data) return ctx.finish(bffJson({ effect: data } satisfies EffectAnswer));
    if (response.status === 404) {
      return ctx.finish(bffJson({ effect: null } satisfies EffectAnswer));
    }
    const invalid = Object.values(fieldErrorsOf(error))[0];
    if (response.status === 400 && invalid) {
      return ctx.finish(bffJson({ effect: null, invalid } satisfies EffectAnswer));
    }
    return ctx.finish(bffFailure('Fee effect', response, error));
  } catch (e) {
    console.error('Fee effect failed', e instanceof Error ? e.name : 'error');
    return ctx.finish(bffProblem(502, 'server.error'));
  }
}
