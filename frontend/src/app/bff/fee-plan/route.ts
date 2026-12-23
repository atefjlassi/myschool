import type { NextRequest } from 'next/server';
import { z } from 'zod';
import type { FeePlan } from '@/features/fees/types';
import { bffBody, bffContext, bffFailure, bffJson, bffProblem } from '@/features/students/bff';
import { uuid } from '@/features/students/schemas';

const schema = z.object({ establishmentId: uuid, academicYearId: uuid });

/**
 * POST /bff/fee-plan: the fee plan of a year, or `{ plan: null }`, for the registration (price of
 * the chosen level) and "Changer de classe" (first month at the new price). Read by the four roles.
 */
export async function POST(request: NextRequest) {
  const ctx = await bffContext(request);
  if (!('session' in ctx)) return ctx;
  const parsed = schema.safeParse(await bffBody(request));
  if (!parsed.success) return ctx.finish(bffProblem(400, 'request.invalid'));
  try {
    const { data, error, response } = await ctx.api.GET(
      '/api/v1/establishments/{establishmentId}/academic-years/{academicYearId}/fee-plan',
      { params: { path: parsed.data } },
    );
    if (!data && response.status !== 404) {
      return ctx.finish(bffFailure('Fee plan', response, error));
    }
    return ctx.finish(bffJson({ plan: data ?? null } satisfies { plan: FeePlan | null }));
  } catch (e) {
    console.error('Fee plan failed', e instanceof Error ? e.name : 'error');
    return ctx.finish(bffProblem(502, 'server.error'));
  }
}
