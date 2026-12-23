import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { type CandidatePage, MAX_CANDIDATES } from '@/features/enrollment/types';
import { bffBody, bffContext, bffFailure, bffJson, bffProblem } from '@/features/students/bff';
import { searchQuery } from '@/features/students/phone';
import { uuid } from '@/features/students/schemas';

const schema = z.object({
  establishmentId: uuid,
  academicYearId: uuid,
  offeredLevelId: uuid.optional(),
  schoolClassId: uuid.optional(),
  q: z.string().max(100).optional(),
  locale: z.enum(['fr', 'ar']).optional(),
});

/**
 * POST /bff/service-candidates: active students of the year who can be subscribed to a service
 * (F-104 AC-22), of a level or a class. Without either: every student enrolled in the current year.
 * The first 100 by name.
 */
export async function POST(request: NextRequest) {
  const ctx = await bffContext(request);
  if (!('session' in ctx)) return ctx;
  const parsed = schema.safeParse(await bffBody(request));
  if (!parsed.success) return ctx.finish(bffProblem(400, 'request.invalid'));
  const { establishmentId, academicYearId, offeredLevelId, schoolClassId, locale } = parsed.data;
  const q = parsed.data.q?.trim() ?? '';
  try {
    const { data, error, response } = await ctx.api.GET('/api/v1/students', {
      params: {
        query: {
          status: 'ACTIVE',
          establishment: establishmentId,
          academicYear: academicYearId,
          offeredLevel: offeredLevelId,
          schoolClass: schoolClassId,
          q: q.length >= 2 ? searchQuery(q) : undefined,
          page: 0,
          size: MAX_CANDIDATES,
          sort: locale === 'ar' ? 'lastNameAr,asc' : 'lastNameFr,asc',
        },
      },
    });
    if (!data) return ctx.finish(bffFailure('Service candidates', response, error));
    const placed = !!offeredLevelId || !!schoolClassId;
    const page: CandidatePage = {
      total: data.page.totalElements,
      students: data.content
        // The API lists every active student when neither a level nor a class is asked.
        .filter((s) => placed || s.currentEnrollment)
        .map((s) => ({
          id: s.id,
          matricule: s.matricule,
          lastNameFr: s.lastNameFr,
          firstNameFr: s.firstNameFr,
          lastNameAr: s.lastNameAr,
          firstNameAr: s.firstNameAr,
          className: s.currentEnrollment?.schoolClass?.name ?? null,
        })),
    };
    return ctx.finish(bffJson(page));
  } catch (e) {
    console.error('Service candidates failed', e instanceof Error ? e.name : 'error');
    return ctx.finish(bffProblem(502, 'server.error'));
  }
}
