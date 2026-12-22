import { getClassOverview } from '@/features/enrollment/data';
import { createClasses, deleteClass, updateClass } from '@/features/setup/actions';
import { ClassTable } from '@/features/setup/ClassTable';
import { establishmentContext, listOfferedLevels, listSchoolClasses } from '@/features/setup/data';
import { NoYear } from '@/features/setup/NoYear';
import { selectYear } from '@/features/setup/settings-year';

/** Settings → Classes, grouped by level: add, rename, deactivate, delete (AC-7/8/9). */
export default async function ClassesSettingsPage({
  params,
  searchParams,
}: PageProps<'/[locale]/settings/establishments/[establishmentId]/classes'>) {
  const { establishmentId } = await params;
  const ctx = await establishmentContext(establishmentId);
  const { year } = selectYear(ctx.years, ctx.year, (await searchParams).year);
  if (!year) return <NoYear establishmentId={establishmentId} />;
  const [levels, classes, overview] = await Promise.all([
    listOfferedLevels(establishmentId, year.id),
    listSchoolClasses(establishmentId, year.id),
    getClassOverview(ctx.access.session, establishmentId, year.id),
  ]);
  return (
    <ClassTable
      key={year.id}
      tenantId={ctx.access.tenantId}
      establishmentId={establishmentId}
      academicYearId={year.id}
      levels={levels}
      classes={classes}
      studentCounts={Object.fromEntries(
        (overview?.levels ?? []).flatMap((l) => l.classes.map((c) => [c.id, c.studentCount])),
      )}
      actions={{ create: createClasses, update: updateClass, remove: deleteClass }}
    />
  );
}
