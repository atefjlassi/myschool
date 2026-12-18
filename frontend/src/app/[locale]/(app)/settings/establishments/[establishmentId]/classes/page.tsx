import { getTranslations } from 'next-intl/server';
import { buttonVariants } from '@/components/ui/button';
import { createClasses, deleteClass, updateClass } from '@/features/setup/actions';
import { ClassGenerator } from '@/features/setup/ClassGenerator';
import { ClassTable } from '@/features/setup/ClassTable';
import { establishmentContext, listOfferedLevels, listSchoolClasses } from '@/features/setup/data';
import { selectYear } from '@/features/setup/settings-year';
import { settingsHref } from '@/features/setup/steps';
import { YearSwitcher } from '@/features/setup/YearSwitcher';
import { Link } from '@/i18n/navigation';

/** Settings → Classes: rename/deactivate/delete in place and add more in bulk (AC-7/8/9). */
export default async function ClassesSettingsPage({
  params,
  searchParams,
}: PageProps<'/[locale]/settings/establishments/[establishmentId]/classes'>) {
  const { establishmentId } = await params;
  const ctx = await establishmentContext(establishmentId);
  const { year } = selectYear(ctx.years, ctx.year, (await searchParams).year);
  const [t, ts] = await Promise.all([getTranslations('settings'), getTranslations('setup')]);
  if (!year) {
    return (
      <div className="flex flex-col items-start gap-3" data-testid="settings-no-year">
        <p className="text-sm text-gray-600 dark:text-gray-400">{t('noYear')}</p>
        <Link
          href={`${settingsHref(establishmentId, 'ACADEMIC_YEAR')}?year=new`}
          className={buttonVariants({ variant: 'outline' })}
        >
          {t('newYear')}
        </Link>
      </div>
    );
  }
  const [levels, classes] = await Promise.all([
    listOfferedLevels(establishmentId, year.id),
    listSchoolClasses(establishmentId, year.id),
  ]);
  return (
    <>
      <YearSwitcher
        basePath={settingsHref(establishmentId, 'CLASSES')}
        years={ctx.years}
        selectedId={year.id}
      />
      <ClassTable
        tenantId={ctx.access.tenantId}
        establishmentId={establishmentId}
        academicYearId={year.id}
        levels={levels}
        classes={classes}
        actions={{ update: updateClass, remove: deleteClass }}
      />
      {levels.some((l) => l.active) ? (
        <ClassGenerator
          key={year.id}
          tenantId={ctx.access.tenantId}
          mode="settings"
          establishmentId={establishmentId}
          academicYearId={year.id}
          levels={levels}
          existing={classes}
          action={createClasses}
        />
      ) : (
        <p className="text-sm text-gray-600 dark:text-gray-400" data-testid="classes-no-levels">
          {ts('classes.noLevels')}
        </p>
      )}
    </>
  );
}
