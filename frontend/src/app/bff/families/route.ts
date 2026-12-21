import type { NextRequest } from 'next/server';
import { bffBody, bffContext, bffFailure, bffJson, bffProblem } from '@/features/students/bff';
import { searchQuery } from '@/features/students/phone';

/**
 * POST /bff/families `{q}`: family search of the "Changer de famille" dialog (design §3.5), the
 * families visible to the caller (G7). POST rather than GET so a typed phone never lands in a
 * URL. Returns the first 10 matches with what the radio cards show.
 */
export async function POST(request: NextRequest) {
  const ctx = await bffContext(request);
  if (!('session' in ctx)) return ctx;
  const body = await bffBody(request);
  const raw = body?.q;
  if (typeof raw !== 'string' || raw.trim().length < 2 || raw.length > 100) {
    return ctx.finish(bffProblem(400, 'request.invalid'));
  }
  try {
    const { data, error, response } = await ctx.api.GET('/api/v1/families', {
      params: { query: { q: searchQuery(raw), page: 0, size: 10 } },
    });
    if (!data) return ctx.finish(bffFailure('Family search', response, error));
    return ctx.finish(
      bffJson({
        content: data.content.map((f) => ({
          id: f.id,
          primaryGuardian: f.primaryGuardian,
          activeStudentCount: f.activeStudentCount,
        })),
      }),
    );
  } catch (e) {
    console.error('Family search failed', e instanceof Error ? e.name : 'error');
    return ctx.finish(bffProblem(502, 'server.error'));
  }
}
