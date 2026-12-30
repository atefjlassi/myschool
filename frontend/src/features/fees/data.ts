import 'server-only';
import { cache } from 'react';
import { getClassOverview, listYears } from '@/features/enrollment/data';
import { currentYear } from '@/features/setup/current-year';
import { establishmentName } from '@/features/students/names';
import { requireStudentsAccess } from '@/features/students/data';
import { apiFor } from '@/lib/api/client';
import { apiError } from '@/lib/api/problem';
import type { Session } from '@/lib/auth/session';
import { todayInTunis } from '@/lib/dates';
import type {
  ActivationPreview,
  CopySource,
  FeePlan,
  PlanLevel,
  PlanRef,
  PlanService,
} from './types';

type Year = { establishmentId: string; academicYearId: string };
type Search = Record<string, string | string[] | undefined>;

/** The plan of a school year, or `null`: none yet. */
export const getFeePlan = cache(async (session: Session, ref: Year): Promise<FeePlan | null> => {
  const { data, error, response } = await apiFor(session).GET(
    '/api/v1/establishments/{establishmentId}/academic-years/{academicYearId}/fee-plan',
    { params: { path: ref }, cache: 'no-store' },
  );
  if (response.status === 404) return null;
  if (!data) throw apiError('GET …/fee-plan', response, error);
  return data;
});

/** AC-6; `null` when the plan is active already. */
export async function getActivationPreview(
  session: Session,
  ref: Year,
): Promise<ActivationPreview | null> {
  const { data, error, response } = await apiFor(session).GET(
    '/api/v1/establishments/{establishmentId}/academic-years/{academicYearId}/fee-plan/activation-preview',
    { params: { path: ref }, cache: 'no-store' },
  );
  if (response.status === 409) return null;
  if (!data) throw apiError('GET …/fee-plan/activation-preview', response, error);
  return data;
}

async function activeServices(session: Session, establishmentId: string): Promise<PlanService[]> {
  const { data, error, response } = await apiFor(session).GET(
    '/api/v1/establishments/{establishmentId}/school-services',
    { params: { path: { establishmentId } }, cache: 'no-store' },
  );
  if (!data) throw apiError('GET …/school-services', response, error);
  return data.content.filter((s) => s.active);
}

/**
 * What both fee plan pages need, for every reader of students (AC-41): `?establishment=` and
 * `?year=` choose the plan; by default the first establishment and its current year.
 */
export async function loadFeePlanPage(search: Search) {
  const access = await requireStudentsAccess();
  const { session } = access;
  const establishment =
    access.establishments.find((e) => e.id === search.establishment) ??
    access.establishments[0] ??
    null;
  const years = establishment ? await listYears(session, establishment.id) : [];
  const year = years.find((y) => y.id === search.year) ?? currentYear(years, todayInTunis());
  const manages = establishment?.roles.some((r) => r === 'OWNER' || r === 'DIRECTOR') ?? false;
  const base = { access, establishment, years, canEdit: manages && !access.suspended };
  if (!establishment || !year) return { ...base, year: null, ref: null, plan: null, levels: [] };
  const ref: PlanRef = {
    tenantId: access.tenantId,
    establishmentId: establishment.id,
    academicYearId: year.id,
  };
  const path = { establishmentId: establishment.id, academicYearId: year.id };
  const [plan, overview] = await Promise.all([
    getFeePlan(session, path),
    getClassOverview(session, establishment.id, year.id),
  ]);
  const levels: PlanLevel[] = (overview?.levels ?? []).map((l) => ({
    id: l.level.id,
    shortCode: l.level.shortCode,
    labelFr: l.level.labelFr,
    labelAr: l.level.labelAr,
    students: l.withoutClassCount + l.classes.reduce((n, c) => n + c.studentCount, 0),
  }));
  return { ...base, year, ref, plan, levels };
}

/** Services that may get a fee; only for who can add one. */
export const servicesFor = (session: Session, establishmentId: string, canEdit: boolean) =>
  canEdit ? activeServices(session, establishmentId) : Promise.resolve([]);

/** AC-8: the plans of the user's other years and establishments (few: read one by one). */
export async function copySources(ref: PlanRef, locale: string): Promise<CopySource[]> {
  const { session, establishments } = await requireStudentsAccess();
  const managed = establishments.filter((e) =>
    e.roles.some((r) => r === 'OWNER' || r === 'DIRECTOR'),
  );
  const found = await Promise.all(
    managed.map(async (e) => {
      const years = (await listYears(session, e.id)).filter((y) => y.id !== ref.academicYearId);
      return Promise.all(
        years.map(async (y) => {
          const source = { establishmentId: e.id, academicYearId: y.id };
          const plan = await getFeePlan(session, source);
          return plan && { ...source, label: `${establishmentName(e, locale)} · ${y.label}` };
        }),
      );
    }),
  );
  return found.flat().filter((s) => s !== null);
}
