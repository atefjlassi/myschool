import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { bffBody, bffContext, bffFailure, bffJson, bffProblem } from '@/features/students/bff';
import { uuid } from '@/features/students/schemas';

const schema = z.object({ establishmentId: uuid, q: z.string().trim().min(2).max(100) });

/**
 * POST /bff/family-accounts: the family that pays, by name or matricule (F-105 AC-2). POST, so that
 * a name never lands in a URL. The first 20.
 */
export async function POST(request: NextRequest) {
  const ctx = await bffContext(request);
  if (!('session' in ctx)) return ctx;
  const parsed = schema.safeParse(await bffBody(request));
  if (!parsed.success) return ctx.finish(bffProblem(400, 'request.invalid'));
  const { establishmentId, q } = parsed.data;
  try {
    const { data, error, response } = await ctx.api.GET(
      '/api/v1/establishments/{establishmentId}/family-accounts',
      { params: { path: { establishmentId }, query: { q, page: 0, size: 20 } } },
    );
    if (!data) return ctx.finish(bffFailure('Family account search', response, error));
    return ctx.finish(bffJson(data));
  } catch (e) {
    console.error('Family account search failed', e instanceof Error ? e.name : 'error');
    return ctx.finish(bffProblem(502, 'server.error'));
  }
}
