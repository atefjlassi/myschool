import { notFound, unstable_rethrow } from 'next/navigation';
import { getLocale, setRequestLocale } from 'next-intl/server';
import {
  addStudentsToClass,
  cancelEnrollment,
  changeClass,
  enrollStudent,
} from '@/features/enrollment/actions';
import { classHref } from '@/features/enrollment/components/ClassesView';
import { ClassView } from '@/features/enrollment/components/ClassView';
import { PlaceStudentsButton } from '@/features/enrollment/components/PlaceStudentsButton';
import { getClassOverview, listYears } from '@/features/enrollment/data';
import { WRITE_ROLES } from '@/features/students/access';
import { isUuid, listClassStudents, requireStudentsAccess } from '@/features/students/data';
import { establishmentName } from '@/features/students/names';
import type { StudentPage } from '@/features/students/types';
import { levelSubjectsHref } from '@/features/subjects/hrefs';
import { ClassSubjects } from '@/features/teaching/components/ClassSubjects';
import { loadClassTeachers } from '@/features/teaching/data';

/** One class (F-103 AC-15), and who teaches what in it (`?tab=subjects`, F-201 AC-19). Unknown, deactivated or out-of-scope classes give the 404 page. */
export default async function ClassPage({
  params,
  searchParams,
}: PageProps<'/[locale]/classes/[establishmentId]/[academicYearId]/[schoolClassId]'>) {
  const { locale, establishmentId, academicYearId, schoolClassId } = await params;
  setRequestLocale(locale);
  const access = await requireStudentsAccess();
  const establishment = access.establishments.find((e) => e.id === establishmentId);
  if (!establishment || !isUuid(academicYearId) || !isUuid(schoolClassId)) notFound();
  const [overview, years] = await Promise.all([
    getClassOverview(access.session, establishmentId, academicYearId),
    listYears(access.session, establishmentId),
  ]);
  const level = overview?.levels.find((l) => l.classes.some((c) => c.id === schoolClassId));
  const schoolClass = level?.classes.find((c) => c.id === schoolClassId);
  if (!overview || !level || !schoolClass) notFound();

  const sp = await searchParams;
  const tab = sp.tab === 'subjects' ? 'subjects' : 'students';
  const q = typeof sp.q === 'string' && sp.q.trim().length >= 2 ? sp.q.trim() : undefined;
  const page = Math.max(0, Math.trunc(Number(sp.page ?? 0)) || 0);
  let data: StudentPage | null = null;
  try {
    if (tab === 'students')
      data = await listClassStudents(
        access.session,
        { schoolClassId, academicYearId, q: q?.slice(0, 100), page },
        await getLocale(),
      );
  } catch (e) {
    unstable_rethrow(e);
  }
  const teachers = await loadClassTeachers(access.session, {
    establishmentId,
    academicYearId,
    schoolClassId,
  });
  const manages = establishment.roles.some((r) => r === 'OWNER' || r === 'DIRECTOR');
  const canWrite =
    overview.open && !access.suspended && establishment.roles.some((r) => WRITE_ROLES.includes(r));
  const ref = { tenantId: access.tenantId, establishmentId, academicYearId };
  return (
    <ClassView
      schoolClass={schoolClass}
      level={level.level}
      establishment={establishmentName(establishment, await getLocale())}
      yearLabel={overview.academicYearLabel}
      backHref={`/classes?establishment=${establishmentId}&year=${academicYearId}`}
      href={classHref(establishmentId, academicYearId, schoolClassId)}
      q={q}
      data={data}
      tab={tab}
      subjectCount={teachers ? (teachers.subjects?.length ?? 0) : undefined}
      subjects={
        <ClassSubjects
          data={teachers}
          levelHref={
            manages ? levelSubjectsHref(establishmentId, level.level.id, academicYearId) : null
          }
        />
      }
      add={
        canWrite && (
          <PlaceStudentsButton
            {...ref}
            yearStart={years.find((y) => y.id === academicYearId)?.startDate ?? ''}
            level={level}
            fixedClassId={schoolClassId}
            action={addStudentsToClass}
          />
        )
      }
      change={
        canWrite
          ? {
              ...ref,
              actions: { enroll: enrollStudent, change: changeClass, cancel: cancelEnrollment },
            }
          : null
      }
    />
  );
}
