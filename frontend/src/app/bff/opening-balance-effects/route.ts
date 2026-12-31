import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { MAX_EFFECTS } from '@/features/opening-balances/types';
import { bffBody, bffContext, bffFailure, bffJson, bffProblem } from '@/features/students/bff';
import { uuid } from '@/features/students/schemas';

const money = z.string().regex(/^\d{1,9}\.\d{3}$/);
const schema = z.object({
  establishmentId: uuid,
  rows: z
    .array(
      z.object({
        studentId: uuid,
        version: z.number().int().nullish(),
        kind: z.enum(['OWED', 'PAID_AHEAD']).nullish(),
        amount: money.nullish(),
      }),
    )
    .min(1)
    .max(MAX_EFFECTS),
});

/**
 * POST /bff/opening-balance-effects: what the typed amounts give, before saving (F-110 AC-10). Changes
 * nothing.
 */
export async function POST(request: NextRequest) {
  const ctx = await bffContext(request);
  if (!('session' in ctx)) return ctx;
  const parsed = schema.safeParse(await bffBody(request));
  if (!parsed.success) return ctx.finish(bffProblem(400, 'request.invalid'));
  const { establishmentId, rows } = parsed.data;
  try {
    const { data, error, response } = await ctx.api.POST(
      '/api/v1/establishments/{establishmentId}/opening-balance-effects',
      { params: { path: { establishmentId } }, body: { rows } },
    );
    if (!data) return ctx.finish(bffFailure('Opening balance effects', response, error));
    return ctx.finish(bffJson(data));
  } catch (e) {
    console.error('Opening balance effects failed', e instanceof Error ? e.name : 'error');
    return ctx.finish(bffProblem(502, 'server.error'));
  }
}
