import { notFound } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { nameOf } from '@/features/setup/catalog-label';
import { establishmentContext } from '@/features/setup/data';
import { selectYear } from '@/features/setup/settings-year';
import {
  createSubject,
  readLevelSubjects,
  renameSubject,
  saveLevelSubjects,
  subjectTeachers,
} from '@/features/subjects/actions';
import { LevelSubjectsForm } from '@/features/subjects/components/LevelSubjectsForm';
import { getLevelSubjects, listSubjects, readOnlyReason } from '@/features/subjects/data';

/** Subjects of one level (F-201 AC-4 to AC-12). A level of another year, or preschool, gives the 404 page. */
export default async function LevelSubjectsPage({
  params,
  searchParams,
}: PageProps<'/[locale]/settings/establishments/[establishmentId]/subjects/[offeredLevelId]'>) {
  const { establishmentId, offeredLevelId } = await params;
  const ctx = await establishmentContext(establishmentId);
  const { year } = selectYear(ctx.years, ctx.year, (await searchParams).year);
  if (!year) notFound();
  const path = { establishmentId, academicYearId: year.id, offeredLevelId };
  const { session, tenantId } = ctx.access;
  const [level, subjects] = await Promise.all([
    getLevelSubjects(session, path),
    listSubjects(session, establishmentId),
  ]);
  if (!level) notFound();
  return (
    <LevelSubjectsForm
      key={offeredLevelId}
      tenantId={tenantId}
      path={path}
      schoolName={nameOf(ctx.establishment, await getLocale())}
      initial={level}
      schoolSubjects={subjects}
      readOnly={await readOnlyReason(level.open)}
      actions={{
        save: saveLevelSubjects,
        read: readLevelSubjects,
        teachersOf: subjectTeachers,
        create: createSubject,
        rename: renameSubject,
      }}
    />
  );
}
