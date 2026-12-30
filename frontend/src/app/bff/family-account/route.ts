import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { bffBody, bffContext, bffFailure, bffJson, bffProblem } from '@/features/students/bff';
import { uuid } from '@/features/students/schemas';

const schema = z.object({ establishmentId: uuid, familyId: uuid });

/**
 * POST /bff/family-account: what a family still has to pay here, when its line is opened in "Impayés"
 * (F-106 AC-5): the same amounts as on its page.
 */
export async function POST(request: NextRequest) {
  const ctx = await bffContext(request);
  if (!('session' in ctx)) return ctx;
  const parsed = schema.safeParse(await bffBody(request));
  if (!parsed.success) return ctx.finish(bffProblem(400, 'request.invalid'));
  try {
    const { data, error, response } = await ctx.api.GET(
      '/api/v1/establishments/{establishmentId}/family-accounts/{familyId}',
      { params: { path: parsed.data } },
    );
    if (!data) return ctx.finish(bffFailure('Family account', response, error));
    return ctx.finish(bffJson(data));
  } catch (e) {
    console.error('Family account failed', e instanceof Error ? e.name : 'error');
    return ctx.finish(bffProblem(502, 'server.error'));
  }
}
