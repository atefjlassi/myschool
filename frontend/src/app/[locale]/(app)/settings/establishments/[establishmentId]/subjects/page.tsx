import { establishmentContext } from '@/features/setup/data';
import { NoYear } from '@/features/setup/NoYear';
import { selectYear } from '@/features/setup/settings-year';
import { fillUsualSubjects } from '@/features/subjects/actions';
import { SubjectsOverview } from '@/features/subjects/components/SubjectsOverview';
import { loadSubjectsPage, readOnlyReason } from '@/features/subjects/data';

/** Settings → Matières (F-201 AC-1 to AC-3): subjects and coefficients of each level of the year. */
export default async function SubjectsSettingsPage({
  params,
  searchParams,
}: PageProps<'/[locale]/settings/establishments/[establishmentId]/subjects'>) {
  const { establishmentId } = await params;
  const ctx = await establishmentContext(establishmentId);
  const { year } = selectYear(ctx.years, ctx.year, (await searchParams).year);
  if (!year) return <NoYear establishmentId={establishmentId} />;
  const path = { establishmentId, academicYearId: year.id };
  const data = await loadSubjectsPage(ctx.access.session, path);
  return (
    <SubjectsOverview
      key={year.id}
      tenantId={ctx.access.tenantId}
      path={path}
      data={data}
      readOnly={await readOnlyReason(data?.overview.open ?? true)}
      fill={fillUsualSubjects}
    />
  );
}
