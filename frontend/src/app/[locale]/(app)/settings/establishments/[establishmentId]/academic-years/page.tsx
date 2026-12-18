import { getTranslations } from 'next-intl/server';
import { AcademicYearDeleteButton } from '@/features/setup/AcademicYearDeleteButton';
import { AcademicYearForm } from '@/features/setup/AcademicYearForm';
import { deleteAcademicYear, saveAcademicYear } from '@/features/setup/actions';
import { establishmentContext } from '@/features/setup/data';
import { selectYear } from '@/features/setup/settings-year';
import { settingsHref } from '@/features/setup/steps';
import { YearSwitcher } from '@/features/setup/YearSwitcher';
import { todayInTunis } from '@/lib/dates';

/** Settings → Années scolaires: edit any year, add a new one, delete an unused one (AC-4/AC-9). */
export default async function AcademicYearsSettingsPage({
  params,
  searchParams,
}: PageProps<'/[locale]/settings/establishments/[establishmentId]/academic-years'>) {
  const { establishmentId } = await params;
  const ctx = await establishmentContext(establishmentId);
  const { year, isNew } = selectYear(ctx.years, ctx.year, (await searchParams).year);
  const t = await getTranslations('settings');
  return (
    <>
      <YearSwitcher
        basePath={settingsHref(establishmentId, 'ACADEMIC_YEAR')}
        years={ctx.years}
        selectedId={year?.id ?? null}
        allowNew
        isNew={isNew || !year}
      />
      <h3 className="text-base font-semibold text-gray-800 dark:text-white/90">
        {year ? year.label : t('newYear')}
      </h3>
      <AcademicYearForm
        key={year?.id ?? 'new'}
        tenantId={ctx.access.tenantId}
        mode="settings"
        establishmentId={establishmentId}
        year={year}
        today={todayInTunis()}
        copySources={[]}
        action={saveAcademicYear}
      />
      {year && (
        <AcademicYearDeleteButton
          tenantId={ctx.access.tenantId}
          establishmentId={establishmentId}
          year={year}
          action={deleteAcademicYear}
        />
      )}
    </>
  );
}
