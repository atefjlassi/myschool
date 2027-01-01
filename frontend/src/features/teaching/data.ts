import 'server-only';
import { redirect, unstable_rethrow } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { cache } from 'react';
import { getClassOverview } from '@/features/enrollment/data';
import { getMe } from '@/features/me/data';
import { isUuid } from '@/features/setup/data';
import { onlyTeaches } from '@/features/shell/nav-items';
import type { StaffMember } from '@/features/staff/types';
import { establishmentName } from '@/features/students/names';
import { apiFor } from '@/lib/api/client';
import { apiError } from '@/lib/api/problem';
import { requireSession } from '@/lib/auth/get-session';
import type { Session } from '@/lib/auth/session';
import type {
  ClassPath,
  ClassTeacherList,
  MyClass,
  MyClasses,
  TeacherClasses,
  TeacherSchool,
} from './types';

/** Guard of the pages of a teacher. Hiding them is cosmetic: the API decides. */
export const requireTeacher = cache(async () => {
  const session = await requireSession();
  const me = await getMe();
  if (!session.activeTenantId || !me.roles.includes('TEACHER')) {
    redirect(`/${await getLocale()}/forbidden`);
  }
  // AC-11: "Mes classes" is the home page of a person who only teaches.
  return { session, home: onlyTeaches(me.roles) ? '/' : '/my-classes' };
});

/** `null` when the classes could not be loaded: the page says so. */
export const loadMyClasses = cache(async (session: Session): Promise<MyClasses | null> => {
  try {
    const { data, error, response } = await apiFor(session).GET('/api/v1/my-classes', {
      cache: 'no-store',
    });
    if (!data) throw apiError('GET /api/v1/my-classes', response, error);
    return data;
  } catch (e) {
    unstable_rethrow(e);
    console.error('Failed to load my classes', e instanceof Error ? e.name : 'error');
    return null;
  }
});

/**
 * Null: not a class of this teacher now, the same answer for any other class. Each call writes a `viewed` audit event:
 * call it once per page.
 */
export async function getMyClass(session: Session, schoolClassId: string): Promise<MyClass | null> {
  if (!isUuid(schoolClassId)) return null;
  const { data, error, response } = await apiFor(session).GET(
    '/api/v1/my-classes/{schoolClassId}',
    { params: { path: { schoolClassId } }, cache: 'no-store' },
  );
  if (response.status === 404) return null;
  if (!data) throw apiError('GET /api/v1/my-classes/{schoolClassId}', response, error);
  return data;
}

async function getTeacherClasses(
  session: Session,
  establishmentId: string,
  userId: string,
): Promise<TeacherClasses> {
  const { data, error, response } = await apiFor(session).GET(
    '/api/v1/establishments/{establishmentId}/teachers/{userId}/classes',
    { params: { path: { establishmentId, userId } }, cache: 'no-store' },
  );
  if (!data) throw apiError('GET …/teachers/{userId}/classes', response, error);
  return data;
}

/** AC-6: the schools where this person teaches and that the user manages, with the classes to choose from. */
export async function loadTeacherSchools(
  session: Session,
  member: StaffMember,
  locale: string,
): Promise<TeacherSchool[]> {
  const schools = member.accesses.flatMap((a) =>
    a.role === 'TEACHER' && a.manageable && a.establishment ? [a.establishment] : [],
  );
  return Promise.all(
    schools.map(async (school) => {
      const shown = { id: school.id, label: establishmentName(school, locale) };
      try {
        const data = await getTeacherClasses(session, school.id, member.userId);
        const overview =
          data.open && data.academicYearId
            ? await getClassOverview(session, school.id, data.academicYearId)
            : null;
        return { ...shown, data, levels: overview?.levels ?? [] };
      } catch (e) {
        unstable_rethrow(e);
        console.error('Failed to load teacher classes', e instanceof Error ? e.name : 'error');
        return { ...shown, data: null, levels: [] };
      }
    }),
  );
}

/** AC-10, and the subjects of the class (F-201 AC-19). `null` when they could not be loaded: the page of the class stays usable. */
export async function loadClassTeachers(
  session: Session,
  path: ClassPath,
): Promise<ClassTeacherList | null> {
  try {
    const { data, error, response } = await apiFor(session).GET(
      '/api/v1/establishments/{establishmentId}/academic-years/{academicYearId}/school-classes/{schoolClassId}/teachers',
      { params: { path }, cache: 'no-store' },
    );
    if (!data) throw apiError('GET …/school-classes/{schoolClassId}/teachers', response, error);
    return data;
  } catch (e) {
    unstable_rethrow(e);
    console.error('Failed to load class teachers', e instanceof Error ? e.name : 'error');
    return null;
  }
}
