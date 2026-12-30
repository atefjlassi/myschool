import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { lateQuery, SITUATIONS } from '@/features/payments/tracking/filters';
import { LATE_DAYS, type LateSearchAnswer } from '@/features/payments/types';
import { bffBody, bffContext, bffFailure, bffJson, bffProblem } from '@/features/students/bff';
import { uuid } from '@/features/students/schemas';

const schema = z.object({
  establishmentId: uuid,
  q: z.string().trim().min(2).max(100),
  level: uuid.optional(),
  schoolClass: uuid.optional(),
  lateDays: z.enum(LATE_DAYS).optional(),
  situation: z.enum(SITUATIONS).optional(),
  sort: z.enum(['late,desc', 'lateSince,asc']),
  page: z.number().int().min(0),
  /** OWNER: the total of the lines found (AC-29). The API refuses it to the others. */
  totals: z.boolean(),
});

/** POST /bff/late-families: search in "Impayés" (F-106 AC-13). The text stays out of the URL. */
export async function POST(request: NextRequest) {
  const ctx = await bffContext(request);
  if (!('session' in ctx)) return ctx;
  const parsed = schema.safeParse(await bffBody(request));
  if (!parsed.success) return ctx.finish(bffProblem(400, 'request.invalid'));
  const { establishmentId, q, sort, page, totals, ...filters } = parsed.data;
  const path = { establishmentId };
  const query = { q, ...lateQuery(filters) };
  try {
    const [found, sums] = await Promise.all([
      ctx.api.GET('/api/v1/establishments/{establishmentId}/late-families', {
        params: { path, query: { ...query, sort, page, size: 25 } },
      }),
      totals
        ? ctx.api.GET('/api/v1/establishments/{establishmentId}/money-totals', {
            params: { path, query },
          })
        : null,
    ]);
    if (!found.data) {
      return ctx.finish(bffFailure('Late families search', found.response, found.error));
    }
    const foundLate = sums?.data?.foundLate ?? null;
    return ctx.finish(bffJson({ ...found.data, foundLate } satisfies LateSearchAnswer));
  } catch (e) {
    console.error('Late families search failed', e instanceof Error ? e.name : 'error');
    return ctx.finish(bffProblem(502, 'server.error'));
  }
}
