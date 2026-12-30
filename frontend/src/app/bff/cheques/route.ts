import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { CHEQUE_GROUPS } from '@/features/payments/types';
import { bffBody, bffContext, bffFailure, bffJson, bffProblem } from '@/features/students/bff';
import { uuid } from '@/features/students/schemas';

const schema = z.object({
  establishmentId: uuid,
  q: z.string().trim().min(2).max(100),
  group: z.enum(CHEQUE_GROUPS),
  method: z.enum(['CHEQUE', 'BILL_OF_EXCHANGE']).optional(),
  bank: z.string().min(1).max(100).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  page: z.number().int().min(0),
});

/**
 * POST /bff/cheques: search in "Chèques et traites" (F-106 AC-20), by family or by number. The text
 * stays out of the URL.
 */
export async function POST(request: NextRequest) {
  const ctx = await bffContext(request);
  if (!('session' in ctx)) return ctx;
  const parsed = schema.safeParse(await bffBody(request));
  if (!parsed.success) return ctx.finish(bffProblem(400, 'request.invalid'));
  const { establishmentId, ...query } = parsed.data;
  try {
    const { data, error, response } = await ctx.api.GET(
      '/api/v1/establishments/{establishmentId}/cheques',
      { params: { path: { establishmentId }, query: { ...query, size: 25 } } },
    );
    if (!data) return ctx.finish(bffFailure('Cheque search', response, error));
    return ctx.finish(bffJson(data));
  } catch (e) {
    console.error('Cheque search failed', e instanceof Error ? e.name : 'error');
    return ctx.finish(bffProblem(502, 'server.error'));
  }
}
