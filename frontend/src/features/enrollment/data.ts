import 'server-only';
import { currentYear } from '@/features/setup/current-year';
import { apiFor } from '@/lib/api/client';
import { apiError } from '@/lib/api/problem';
import type { components } from '@/lib/api/schema';
import type { Session } from '@/lib/auth/session';
import { todayInTunis } from '@/lib/dates';
import type { ClassOverview, EnrollmentList } from './types';

export type AcademicYear = components['schemas']['AcademicYear'];

/** School years of an establishment for every reader of students (F-103), most recent first. */
export async function listYears(
  session: Session,
  establishmentId: string,
): Promise<AcademicYear[]> {
  const { data, error, response } = await apiFor(session).GET(
    '/api/v1/establishments/{establishmentId}/academic-years',
    { params: { path: { establishmentId } }, cache: 'no-store' },
  );
  if (!data) throw apiError('GET /api/v1/establishments/{id}/academic-years', response, error);
  return data.content;
}

/** Levels and classes of a year with their number of students, or `null` (unknown year). */
export async function getClassOverview(
  session: Session,
  establishmentId: string,
  academicYearId: string,
): Promise<ClassOverview | null> {
  const { data, error, response } = await apiFor(session).GET(
    '/api/v1/establishments/{establishmentId}/academic-years/{academicYearId}/class-overview',
    { params: { path: { establishmentId, academicYearId } }, cache: 'no-store' },
  );
  if (response.status === 404) return null;
  if (!data) throw apiError('GET …/class-overview', response, error);
  return data;
}

/** The current year's levels and classes of an establishment, or `null` without a year. */
export async function currentClassOverview(
  session: Session,
  establishmentId: string,
): Promise<ClassOverview | null> {
  const year = currentYear(await listYears(session, establishmentId), todayInTunis());
  return year ? getClassOverview(session, establishmentId, year.id) : null;
}

export async function listEnrollments(
  session: Session,
  studentId: string,
): Promise<EnrollmentList> {
  const { data, error, response } = await apiFor(session).GET(
    '/api/v1/students/{studentId}/enrollments',
    { params: { path: { studentId } }, cache: 'no-store' },
  );
  if (!data) throw apiError('GET /api/v1/students/{id}/enrollments', response, error);
  return data;
}
