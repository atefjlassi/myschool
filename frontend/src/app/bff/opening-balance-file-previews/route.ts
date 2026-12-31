import type { NextRequest } from 'next/server';
import { MAX_FILE_BYTES } from '@/features/student-import/types';
import { bffContext, bffFailure, bffJson, bffProblem } from '@/features/students/bff';
import { uuid } from '@/features/students/schemas';
import { fieldErrorsOf } from '@/lib/api/problem';

/**
 * POST /bff/opening-balance-file-previews (multipart `file`, `establishmentId`): calculates a filled in Excel
 * file (F-110 AC-26). A route handler, not a Server Action: those are limited to 1 MB. The file passes
 * through; nothing of it is kept or logged.
 */
export async function POST(request: NextRequest) {
  const ctx = await bffContext(request);
  if (!('session' in ctx)) return ctx;
  const tooLarge = () =>
    ctx.finish(bffJson({ code: 'request.invalid', fieldErrors: { file: 'import.tooLarge' } }, 400));
  // Refused before the body is read; 100 KB for the form around the file.
  if (Number(request.headers.get('content-length') ?? 0) > MAX_FILE_BYTES + 100_000) {
    return tooLarge();
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return ctx.finish(bffProblem(400, 'request.invalid'));
  }
  const file = form.get('file');
  const establishmentId = uuid.safeParse(form.get('establishmentId'));
  if (!(file instanceof File) || !establishmentId.success) {
    return ctx.finish(bffProblem(400, 'request.invalid'));
  }
  if (file.size > MAX_FILE_BYTES) return tooLarge();
  try {
    const { data, error, response } = await ctx.api.POST(
      '/api/v1/establishments/{establishmentId}/opening-balance-file-previews',
      {
        params: { path: { establishmentId: establishmentId.data } },
        // The generated type of a binary part is `string`.
        body: { file: file as unknown as string },
        bodySerializer: () => {
          const out = new FormData();
          out.append('file', file, file.name);
          return out;
        },
      },
    );
    if (data) return ctx.finish(bffJson(data));
    const fieldErrors = fieldErrorsOf(error);
    if (response.status === 400 && Object.keys(fieldErrors).length > 0) {
      return ctx.finish(bffJson({ code: 'request.invalid', fieldErrors }, 400));
    }
    return ctx.finish(bffFailure('Opening balance preview', response, error));
  } catch (e) {
    console.error('Opening balance preview failed', e instanceof Error ? e.name : 'error');
    return ctx.finish(bffProblem(502, 'server.error'));
  }
}
