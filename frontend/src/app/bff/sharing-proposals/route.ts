import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { METHODS, type ProposalAnswer } from '@/features/payments/types';
import { bffBody, bffContext, bffFailure, bffJson, bffProblem } from '@/features/students/bff';
import { uuid } from '@/features/students/schemas';
import { isProblemDetail, toErrorCode } from '@/lib/api/problem';

const money = z.string().regex(/^\d{1,9}\.\d{3}$/);
const schema = z.object({
  establishmentId: uuid,
  familyId: uuid,
  request: z.object({
    means: z
      .array(z.object({ method: z.enum(METHODS), amount: money, date: z.iso.date().optional() }))
      .min(1)
      .max(20),
    sharing: z
      .array(z.object({ installmentId: uuid, amount: money }))
      .max(400)
      .optional(),
  }),
});

/**
 * POST /bff/sharing-proposals: which installments an amount pays, while the user types (F-105 AC-7
 * to AC-10). Changes nothing. Amounts the API refuses → `{ proposal: null, code }`.
 */
export async function POST(request: NextRequest) {
  const ctx = await bffContext(request);
  if (!('session' in ctx)) return ctx;
  const parsed = schema.safeParse(await bffBody(request));
  if (!parsed.success) return ctx.finish(bffProblem(400, 'request.invalid'));
  const { request: body, ...path } = parsed.data;
  try {
    const { data, error, response } = await ctx.api.POST(
      '/api/v1/establishments/{establishmentId}/family-accounts/{familyId}/sharing-proposals',
      { params: { path }, body },
    );
    if (data) return ctx.finish(bffJson({ proposal: data } satisfies ProposalAnswer));
    if ((response.status === 400 || response.status === 409) && isProblemDetail(error)) {
      const code = toErrorCode(error.code);
      return ctx.finish(bffJson({ proposal: null, code } satisfies ProposalAnswer));
    }
    return ctx.finish(bffFailure('Sharing proposal', response, error));
  } catch (e) {
    console.error('Sharing proposal failed', e instanceof Error ? e.name : 'error');
    return ctx.finish(bffProblem(502, 'server.error'));
  }
}
