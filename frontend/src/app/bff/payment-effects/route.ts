import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { bffBody, bffContext, bffFailure, bffJson, bffProblem } from '@/features/students/bff';
import { uuid } from '@/features/students/schemas';

const money = z.string().regex(/^\d{1,12}\.\d{3}$/);
const schema = z.object({
  establishmentId: uuid,
  request: z.object({
    action: z.enum([
      'CLEAR_MEANS',
      'REJECT_MEANS',
      'RETURN_MEANS',
      'PUT_BACK_MEANS',
      'CANCEL_PAYMENT',
      'USE_CREDIT',
      'UNDO_CREDIT_USE',
      'REFUND',
      'CANCEL_REFUND',
      'RELEASE_REVIEW',
    ]),
    familyId: uuid.optional(),
    paymentId: uuid.optional(),
    paymentMeansId: uuid.optional(),
    creditUseId: uuid.optional(),
    refundId: uuid.optional(),
    feeReviewId: uuid.optional(),
    amount: money.optional(),
    sharing: z
      .array(z.object({ installmentId: uuid, amount: money }))
      .max(400)
      .optional(),
  }),
});

/**
 * POST /bff/payment-effects: what a money action would do to the family, asked while its dialog is
 * open (F-105 AC-19 to AC-27, AC-38). Changes nothing; a refusal is `blockedBy` in the answer.
 */
export async function POST(request: NextRequest) {
  const ctx = await bffContext(request);
  if (!('session' in ctx)) return ctx;
  const parsed = schema.safeParse(await bffBody(request));
  if (!parsed.success) return ctx.finish(bffProblem(400, 'request.invalid'));
  const { request: body, ...path } = parsed.data;
  try {
    const { data, error, response } = await ctx.api.POST(
      '/api/v1/establishments/{establishmentId}/payment-effects',
      { params: { path }, body },
    );
    if (!data) return ctx.finish(bffFailure('Payment effect', response, error));
    return ctx.finish(bffJson(data));
  } catch (e) {
    console.error('Payment effect failed', e instanceof Error ? e.name : 'error');
    return ctx.finish(bffProblem(502, 'server.error'));
  }
}
