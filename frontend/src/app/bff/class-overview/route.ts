import type { NextRequest } from 'next/server';
import type { PlacementData } from '@/features/enrollment/types';
import { currentYear } from '@/features/setup/current-year';
import { bffBody, bffContext, bffFailure, bffJson, bffProblem } from '@/features/students/bff';
import { uuid } from '@/features/students/schemas';
import { todayInTunis } from '@/lib/dates';

/**
 * POST /bff/class-overview `{establishmentId, academicYearId?}`: the years a student can be enrolled
 * in, then the levels and classes (with their places) of the asked one, else of the current one
 * (F-103: registration, "Changer de classe", "Changer d'établissement").
 */
export async function POST(request: NextRequest) {
  const ctx = await bffContext(request);
  if (!('session' in ctx)) return ctx;
  const body = await bffBody(request);
  const est = uuid.safeParse(body?.establishmentId);
  const asked = uuid.optional().safeParse(body?.academicYearId);
  if (!est.success || !asked.success) return ctx.finish(bffProblem(400, 'request.invalid'));
  const establishmentId = est.data;
  try {
    const list = await ctx.api.GET('/api/v1/establishments/{establishmentId}/academic-years', {
      params: { path: { establishmentId } },
    });
    if (!list.data) return ctx.finish(bffFailure('Year list', list.response, list.error));
    const today = todayInTunis();
    const years = list.data.content
      .filter((y) => y.endDate >= today)
      .map(({ id, label, startDate, endDate }) => ({ id, label, startDate, endDate }))
      .sort((a, b) => a.startDate.localeCompare(b.startDate));
    const year = asked.data
      ? (years.find((y) => y.id === asked.data) ?? null)
      : currentYear(years, today);
    if (!year)
      return ctx.finish(bffJson({ years, year: null, levels: [] } satisfies PlacementData));
    const overview = await ctx.api.GET(
      '/api/v1/establishments/{establishmentId}/academic-years/{academicYearId}/class-overview',
      { params: { path: { establishmentId, academicYearId: year.id } } },
    );
    if (!overview.data) {
      return ctx.finish(bffFailure('Class overview', overview.response, overview.error));
    }
    return ctx.finish(
      bffJson({ years, year, levels: overview.data.levels } satisfies PlacementData),
    );
  } catch (e) {
    console.error('Class overview failed', e instanceof Error ? e.name : 'error');
    return ctx.finish(bffProblem(502, 'server.error'));
  }
}
