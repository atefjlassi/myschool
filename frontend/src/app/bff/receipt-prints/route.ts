import { type NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { bffBody, bffContext, bffFailure, bffProblem } from '@/features/students/bff';
import { uuid } from '@/features/students/schemas';

const schema = z.object({
  establishmentId: uuid,
  paymentId: uuid,
  language: z.enum(['fr', 'ar']),
});

/**
 * POST /bff/receipt-prints: the receipt as a PDF (F-105 AC-41 to AC-52). Every call writes: the
 * first one gives the original, the next ones a "Duplicata". So never a GET, never retried here,
 * and one call for one click (`receipt-store.ts`).
 */
export async function POST(request: NextRequest) {
  const ctx = await bffContext(request);
  if (!('session' in ctx)) return ctx;
  const parsed = schema.safeParse(await bffBody(request));
  if (!parsed.success) return ctx.finish(bffProblem(400, 'request.invalid'));
  const { language, ...path } = parsed.data;
  try {
    const { data, error, response } = await ctx.api.POST(
      '/api/v1/establishments/{establishmentId}/payments/{paymentId}/receipt-prints',
      { params: { path }, body: { language }, parseAs: 'arrayBuffer' },
    );
    if (!data) return ctx.finish(bffFailure('Receipt', response, error));
    const headers = new Headers({
      'Content-Type': 'application/pdf',
      'X-Content-Type-Options': 'nosniff',
    });
    const copy = response.headers.get('X-Receipt-Copy');
    if (copy) headers.set('X-Receipt-Copy', copy);
    return ctx.finish(new NextResponse(data, { headers }));
  } catch (e) {
    console.error('Receipt failed', e instanceof Error ? e.name : 'error');
    return ctx.finish(bffProblem(502, 'server.error'));
  }
}
