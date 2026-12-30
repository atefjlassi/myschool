import type { NextRequest } from 'next/server';
import { z } from 'zod';
import type { GridMonthAnswer } from '@/features/payments/types';
import { bffBody, bffContext, bffFailure, bffJson, bffProblem } from '@/features/students/bff';
import { uuid } from '@/features/students/schemas';

const schema = z.object({
  establishmentId: uuid,
  academicYearId: uuid,
  studentId: uuid,
  month: z.string().regex(/^(\d{4}-(0[1-9]|1[0-2])|before)$/),
});

/**
 * POST /bff/grid-months: a box of the payment table with what its family still has to pay here, for the
 * window of the box (F-106 AC-49 to AC-51). Changes nothing.
 */
export async function POST(request: NextRequest) {
  const ctx = await bffContext(request);
  if (!('session' in ctx)) return ctx;
  const parsed = schema.safeParse(await bffBody(request));
  if (!parsed.success) return ctx.finish(bffProblem(400, 'request.invalid'));
  const path = parsed.data;
  try {
    const box = await ctx.api.GET(
      '/api/v1/establishments/{establishmentId}/academic-years/{academicYearId}/payment-grid/students/{studentId}/months/{month}',
      { params: { path } },
    );
    if (!box.data) return ctx.finish(bffFailure('Payment box', box.response, box.error));
    const account = await ctx.api.GET(
      '/api/v1/establishments/{establishmentId}/family-accounts/{familyId}',
      {
        params: {
          path: { establishmentId: path.establishmentId, familyId: box.data.familyId },
        },
      },
    );
    if (!account.data) {
      return ctx.finish(bffFailure('Family account', account.response, account.error));
    }
    return ctx.finish(bffJson({ box: box.data, account: account.data } satisfies GridMonthAnswer));
  } catch (e) {
    console.error('Payment box failed', e instanceof Error ? e.name : 'error');
    return ctx.finish(bffProblem(502, 'server.error'));
  }
}
