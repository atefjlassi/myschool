import { type NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { bffBody, bffContext, bffFailure, bffProblem } from '@/features/students/bff';
import { uuid } from '@/features/students/schemas';

const schema = z.object({
  establishmentId: uuid,
  schoolClassId: uuid.nullable(),
  language: z.enum(['FR', 'AR']),
});

/**
 * POST /bff/opening-balance-files: the Excel file to fill in (F-110 AC-23). A POST: each download is
 * audited, because the file holds names of minors. Never cached.
 */
export async function POST(request: NextRequest) {
  const ctx = await bffContext(request);
  if (!('session' in ctx)) return ctx;
  const parsed = schema.safeParse(await bffBody(request));
  if (!parsed.success) return ctx.finish(bffProblem(400, 'request.invalid'));
  const { establishmentId, ...body } = parsed.data;
  try {
    const { data, error, response } = await ctx.api.POST(
      '/api/v1/establishments/{establishmentId}/opening-balance-files',
      { params: { path: { establishmentId } }, body, parseAs: 'arrayBuffer' },
    );
    if (!data) return ctx.finish(bffFailure('Opening balance file', response, error));
    const headers = new Headers({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'X-Content-Type-Options': 'nosniff',
    });
    return ctx.finish(new NextResponse(data, { headers }));
  } catch (e) {
    console.error('Opening balance file failed', e instanceof Error ? e.name : 'error');
    return ctx.finish(bffProblem(502, 'server.error'));
  }
}
