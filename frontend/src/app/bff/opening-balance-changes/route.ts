import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { NO_CLASS } from '@/features/opening-balances/links';
import { bffBody, bffContext, bffFailure, bffJson, bffProblem } from '@/features/students/bff';
import { uuid } from '@/features/students/schemas';

const schema = z.object({ establishmentId: uuid, classId: uuid.or(z.literal(NO_CLASS)) });

/** POST /bff/opening-balance-changes: the last changes of the balances of a class (F-110 AC-13). */
export async function POST(request: NextRequest) {
  const ctx = await bffContext(request);
  if (!('session' in ctx)) return ctx;
  const parsed = schema.safeParse(await bffBody(request));
  if (!parsed.success) return ctx.finish(bffProblem(400, 'request.invalid'));
  const { establishmentId, classId } = parsed.data;
  try {
    const { data, error, response } = await ctx.api.GET(
      '/api/v1/establishments/{establishmentId}/opening-balance-changes',
      {
        params: {
          path: { establishmentId },
          query: {
            size: 100,
            ...(classId === NO_CLASS ? { withoutClass: true } : { schoolClassId: classId }),
          },
        },
      },
    );
    if (!data) return ctx.finish(bffFailure('Opening balance changes', response, error));
    return ctx.finish(bffJson(data));
  } catch (e) {
    console.error('Opening balance changes failed', e instanceof Error ? e.name : 'error');
    return ctx.finish(bffProblem(502, 'server.error'));
  }
}
