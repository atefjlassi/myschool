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

/** Settings → Niveaux (AC-5/6/8a/9); the labels of the saved levels are edited below, folded. */
export default async function LevelsSettingsPage({
  params,
  searchParams,
}: PageProps<'/[locale]/settings/establishments/[establishmentId]/levels'>) {
  const { establishmentId } = await params;
  const ctx = await establishmentContext(establishmentId);
  const { year } = selectYear(ctx.years, ctx.year, (await searchParams).year);
  if (!year) return <NoYear establishmentId={establishmentId} />;
  const [t, catalog, offered, classes] = await Promise.all([
    getTranslations('setup'),
    getCatalog(),
    listOfferedLevels(establishmentId, year.id),
    listSchoolClasses(establishmentId, year.id),
  ]);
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
        action={saveOfferedLevels}
      />
      {offered.length > 0 && (
        <details className="rounded-xl border border-gray-200 p-4 dark:border-gray-800">
          <summary
            className="cursor-pointer text-sm font-medium text-brand-600 dark:text-brand-400"
            data-testid="levels-customize"
          >
            {t('levels.customize')}
          </summary>
          <div className="mt-3">
            <OfferedLevelsTable
              tenantId={ctx.access.tenantId}
              establishmentId={establishmentId}
              academicYearId={year.id}
              offered={offered}
              classCounts={classCounts}
              actions={{ update: updateOfferedLevel, remove: deleteOfferedLevel }}
            />
          </div>
        </details>
      )}
    </>
  );
}
