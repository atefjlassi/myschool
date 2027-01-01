import { Fold } from '@/components/Fold';
import { getTranslations } from 'next-intl/server';
import {
  deleteOfferedLevel,
  saveOfferedLevels,
  updateOfferedLevel,
} from '@/features/setup/actions';
import {
  establishmentContext,
  getCatalog,
  listOfferedLevels,
  listSchoolClasses,
} from '@/features/setup/data';
import { LevelsPicker } from '@/features/setup/LevelsPicker';
import { NoYear } from '@/features/setup/NoYear';
import { OfferedLevelsTable } from '@/features/setup/OfferedLevelsTable';
import { selectYear } from '@/features/setup/settings-year';
import { loadSubjectsPage } from '@/features/subjects/data';

/** Settings → Niveaux (AC-5/6/8a/9); the labels of the saved levels are edited below, folded. */
export default async function LevelsSettingsPage({
  params,
  searchParams,
}: PageProps<'/[locale]/settings/establishments/[establishmentId]/levels'>) {
  const { establishmentId } = await params;
  const ctx = await establishmentContext(establishmentId);
  const { year } = selectYear(ctx.years, ctx.year, (await searchParams).year);
  if (!year) return <NoYear establishmentId={establishmentId} />;
  const path = { establishmentId, academicYearId: year.id };
  const [t, catalog, offered, classes, subjects] = await Promise.all([
    getTranslations('setup'),
    getCatalog(),
    listOfferedLevels(establishmentId, year.id),
    listSchoolClasses(establishmentId, year.id),
    loadSubjectsPage(ctx.access.session, path),
  ]);
  const subjectCounts = Object.fromEntries(
    (subjects?.overview.levels ?? []).map((l) => [l.level.id, l.subjectCount]),
  );
  const classCounts: Record<string, number> = {};
  for (const c of classes) classCounts[c.offeredLevelId] = (classCounts[c.offeredLevelId] ?? 0) + 1;
  return (
    <>
      <LevelsPicker
        key={year.id}
        tenantId={ctx.access.tenantId}
        mode="settings"
        establishmentId={establishmentId}
        academicYearId={year.id}
        catalog={catalog}
        cycles={ctx.establishment.cycles}
        offered={offered}
        classCounts={classCounts}
        subjectCounts={subjectCounts}
        action={saveOfferedLevels}
      />
      {offered.length > 0 && (
        <Fold title={t('levels.customize')} triggerTestId="levels-customize">
          <OfferedLevelsTable
            tenantId={ctx.access.tenantId}
            establishmentId={establishmentId}
            academicYearId={year.id}
            offered={offered}
            classCounts={classCounts}
            actions={{ update: updateOfferedLevel, remove: deleteOfferedLevel }}
          />
        </Fold>
      )}
    </>
  );
}
