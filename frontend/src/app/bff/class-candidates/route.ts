import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { type CandidatePage, MAX_CANDIDATES } from '@/features/enrollment/types';
import { bffBody, bffContext, bffFailure, bffJson, bffProblem } from '@/features/students/bff';
import { searchQuery } from '@/features/students/phone';
import { uuid } from '@/features/students/schemas';

const schema = z.object({
  establishmentId: uuid,
  academicYearId: uuid,
  offeredLevelId: uuid,
  kind: z.enum(['WITHOUT_CLASS', 'NOT_ENROLLED']),
  q: z.string().max(100).optional(),
  locale: z.enum(['fr', 'ar']).optional(),
});

/**
 * POST /bff/class-candidates: active students who can be put in a class of a level (F-103 AC-16):
 * those of the level without a class, or those not enrolled in the year. The first 100 by name.
 */
export async function POST(request: NextRequest) {
  const ctx = await bffContext(request);
  if (!('session' in ctx)) return ctx;
  const parsed = schema.safeParse(await bffBody(request));
  if (!parsed.success) return ctx.finish(bffProblem(400, 'request.invalid'));
  const { establishmentId, academicYearId, offeredLevelId, kind, locale } = parsed.data;
  const q = parsed.data.q?.trim() ?? '';
  try {
    const { data, error, response } = await ctx.api.GET('/api/v1/students', {
      params: {
        query: {
          status: 'ACTIVE',
          establishment: establishmentId,
          academicYear: academicYearId,
          ...(kind === 'WITHOUT_CLASS' && { offeredLevel: offeredLevelId }),
          enrollment: kind,
          q: q.length >= 2 ? searchQuery(q) : undefined,
          page: 0,
          size: MAX_CANDIDATES,
          sort: locale === 'ar' ? 'lastNameAr,asc' : 'lastNameFr,asc',
        },
      },
    });
    if (!data) return ctx.finish(bffFailure('Class candidates', response, error));
    const page: CandidatePage = {
      total: data.page.totalElements,
      students: data.content.map((s) => ({
        id: s.id,
        matricule: s.matricule,
        lastNameFr: s.lastNameFr,
        firstNameFr: s.firstNameFr,
        lastNameAr: s.lastNameAr,
        firstNameAr: s.firstNameAr,
        age: s.age,
        gender: s.gender,
      })),
    };
    return ctx.finish(bffJson(page));
  } catch (e) {
    console.error('Class candidates failed', e instanceof Error ? e.name : 'error');
    return ctx.finish(bffProblem(502, 'server.error'));
  }
}
