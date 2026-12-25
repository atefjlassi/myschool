import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { METHODS, STATUSES } from '@/features/payments/types';
import { bffBody, bffContext, bffFailure, bffJson, bffProblem } from '@/features/students/bff';
import { uuid } from '@/features/students/schemas';

const schema = z.object({
  kind: z.enum(['payments', 'reversals']),
  establishmentId: uuid,
  q: z.string().trim().min(2).max(100),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  method: z.enum(METHODS).optional(),
  status: z.enum(STATUSES).optional(),
  person: uuid.optional(),
  page: z.number().int().min(0),
});

/**
 * POST /bff/payments: search in "Paiements" (F-105 AC-40). The text is a name, a matricule or a
 * receipt number: it stays out of the URL, so out of the history and the access logs.
 */
export async function POST(request: NextRequest) {
  const ctx = await bffContext(request);
  if (!('session' in ctx)) return ctx;
  const parsed = schema.safeParse(await bffBody(request));
  if (!parsed.success) return ctx.finish(bffProblem(400, 'request.invalid'));
  const { kind, establishmentId, method, status, ...query } = parsed.data;
  const path = { establishmentId };
  try {
    const { data, error, response } =
      kind === 'payments'
        ? await ctx.api.GET('/api/v1/establishments/{establishmentId}/payments', {
            params: { path, query: { ...query, method, status, size: 25 } },
          })
        : await ctx.api.GET('/api/v1/establishments/{establishmentId}/payment-reversals', {
            params: { path, query: { ...query, size: 25 } },
          });
    if (!data) return ctx.finish(bffFailure('Payment search', response, error));
    return ctx.finish(bffJson(data));
  } catch (e) {
    console.error('Payment search failed', e instanceof Error ? e.name : 'error');
    return ctx.finish(bffProblem(502, 'server.error'));
  }
}
