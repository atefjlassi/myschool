import { getTranslations } from 'next-intl/server';
import { buttonVariants } from '@/components/ui/button';
import {
  deactivateOfferedLevels,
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
import { OfferedLevelsTable } from '@/features/setup/OfferedLevelsTable';
import { selectYear } from '@/features/setup/settings-year';
import { settingsHref } from '@/features/setup/steps';
import { YearSwitcher } from '@/features/setup/YearSwitcher';
import { Link } from '@/i18n/navigation';

/** Settings → Niveaux et sections (AC-5/6/8/9). */
export default async function LevelsSettingsPage({
  params,
  searchParams,
}: PageProps<'/[locale]/settings/establishments/[establishmentId]/levels'>) {
  const { establishmentId } = await params;
  const ctx = await establishmentContext(establishmentId);
  const { year } = selectYear(ctx.years, ctx.year, (await searchParams).year);
  const t = await getTranslations('settings');
  if (!year)
    return <NoYear establishmentId={establishmentId} label={t('noYear')} cta={t('newYear')} />;
  const [catalog, offered, classes] = await Promise.all([
    getCatalog(),
    listOfferedLevels(establishmentId, year.id),
    listSchoolClasses(establishmentId, year.id),
  ]);
  const classCounts: Record<string, number> = {};
  for (const c of classes) classCounts[c.offeredLevelId] = (classCounts[c.offeredLevelId] ?? 0) + 1;
  return (
    <>
      <YearSwitcher
        basePath={settingsHref(establishmentId, 'LEVELS')}
        years={ctx.years}
        selectedId={year.id}
      />
      <LevelsPicker
        key={year.id}
        tenantId={ctx.access.tenantId}
        mode="settings"
        establishmentId={establishmentId}
        academicYearId={year.id}
        catalog={catalog}
        cycles={ctx.establishment.cycles}
        offered={offered}
        actions={{
          save: saveOfferedLevels,
          deactivate: deactivateOfferedLevels,
          update: updateOfferedLevel,
        }}
      />
      {offered.length > 0 && (
        <OfferedLevelsTable
          tenantId={ctx.access.tenantId}
          establishmentId={establishmentId}
          academicYearId={year.id}
          offered={offered}
          classCounts={classCounts}
          actions={{ update: updateOfferedLevel, remove: deleteOfferedLevel }}
        />
      )}
    </>
  );
}

function NoYear({
  establishmentId,
  label,
  cta,
}: {
  establishmentId: string;
  label: string;
  cta: string;
}) {
  return (
    <div className="flex flex-col items-start gap-3" data-testid="settings-no-year">
      <p className="text-sm text-gray-600 dark:text-gray-400">{label}</p>
      <Link
        href={`${settingsHref(establishmentId, 'ACADEMIC_YEAR')}?year=new`}
        className={buttonVariants({ variant: 'outline' })}
      >
        {cta}
      </Link>
    </div>
  );
}
