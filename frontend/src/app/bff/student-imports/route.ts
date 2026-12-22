import type { NextRequest } from 'next/server';
import type { StudentImportRequest } from '@/features/student-import/types';
import { bffBody, bffContext, bffFailure, bffJson, bffProblem } from '@/features/students/bff';
import { uuid } from '@/features/students/schemas';
import { fieldErrorsOf } from '@/lib/api/problem';

/**
 * POST /bff/student-imports `{establishmentId, request}`: saves the checked families, all or nothing
 * (F-109 AC-10). A route handler because 3000 students exceed the size of a Server Action. The API
 * validates every field; its indexed field errors come back so that each lands on its line.
 */
export async function POST(request: NextRequest) {
  const ctx = await bffContext(request);
  if (!('session' in ctx)) return ctx;
  const body = await bffBody(request);
  const establishmentId = uuid.safeParse(body?.establishmentId);
  if (!establishmentId.success || typeof body?.request !== 'object' || body.request === null) {
    return ctx.finish(bffProblem(400, 'request.invalid'));
  }
  try {
    const { data, error, response } = await ctx.api.POST(
      '/api/v1/establishments/{establishmentId}/student-imports',
      {
        params: { path: { establishmentId: establishmentId.data } },
        body: body.request as StudentImportRequest,
      },
    );
    if (data) return ctx.finish(bffJson({ id: data.id }, 201));
    const fieldErrors = fieldErrorsOf(error);
    if (response.status < 500 && Object.keys(fieldErrors).length > 0) {
      const code = (error as { code?: string } | undefined)?.code ?? 'request.invalid';
      return ctx.finish(bffJson({ code, fieldErrors }, response.status));
    }
    return ctx.finish(bffFailure('Student import', response, error));
  } catch (e) {
    console.error('Student import failed', e instanceof Error ? e.name : 'error');
    return ctx.finish(bffProblem(502, 'server.error'));
  }
}
