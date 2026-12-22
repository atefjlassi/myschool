import type { NextRequest } from 'next/server';
import { bffBody, bffContext, bffFailure, bffJson, bffProblem } from '@/features/students/bff';
import { uuid } from '@/features/students/schemas';

/** POST /bff/enrollments `{studentId}`: school years of a student, for "Changer de classe" from a class. */
export async function POST(request: NextRequest) {
  const ctx = await bffContext(request);
  if (!('session' in ctx)) return ctx;
  const id = uuid.safeParse((await bffBody(request))?.studentId);
  if (!id.success) return ctx.finish(bffProblem(400, 'request.invalid'));
  try {
    const { data, error, response } = await ctx.api.GET(
      '/api/v1/students/{studentId}/enrollments',
      {
        params: { path: { studentId: id.data } },
      },
    );
    if (!data) return ctx.finish(bffFailure('Enrollment list', response, error));
    return ctx.finish(bffJson(data));
  } catch (e) {
    console.error('Enrollment list failed', e instanceof Error ? e.name : 'error');
    return ctx.finish(bffProblem(502, 'server.error'));
  }
}
