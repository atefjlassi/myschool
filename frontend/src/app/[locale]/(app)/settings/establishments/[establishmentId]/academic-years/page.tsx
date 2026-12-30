import { PlusIcon } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { buttonVariants } from '@/components/ui/button';
import { AcademicYearDeleteButton } from '@/features/setup/AcademicYearDeleteButton';
import { AcademicYearForm } from '@/features/setup/AcademicYearForm';
import { deleteAcademicYear, saveAcademicYear } from '@/features/setup/actions';
import { establishmentContext, getCatalog } from '@/features/setup/data';
import { selectYear } from '@/features/setup/settings-year';
import { settingsHref } from '@/features/setup/steps';
import { Link } from '@/i18n/navigation';
import { todayInTunis } from '@/lib/dates';

/** Settings → Année scolaire: edit any year, add a new one, delete an unused one (AC-4/AC-9). */
export default async function AcademicYearsSettingsPage({
  params,
  searchParams,
}: PageProps<'/[locale]/settings/establishments/[establishmentId]/academic-years'>) {
  const { establishmentId } = await params;
  const ctx = await establishmentContext(establishmentId);
  const { year } = selectYear(ctx.years, ctx.year, (await searchParams).year);
  const [t, catalog] = await Promise.all([getTranslations('settings'), getCatalog()]);
  const base = settingsHref(establishmentId, 'ACADEMIC_YEAR');
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-heading text-xl font-semibold">
          {year ? t('yearTitle', { label: `\u2066${year.label}\u2069` }) : t('newYear')}
        </h2>
        {year ? (
          <Link
            href={`${base}?year=new`}
            className={buttonVariants({ variant: 'outline' })}
            data-testid="year-new"
          >
            <PlusIcon data-icon="inline-start" />
            {t('newYear')}
          </Link>
        ) : (
          ctx.years.length > 0 && (
            <Link href={base} className={buttonVariants({ variant: 'outline' })}>
              {t('cancel')}
            </Link>
          )
        )}
      </div>
      <AcademicYearForm
        key={year?.id ?? 'new'}
        tenantId={ctx.access.tenantId}
        mode="settings"
        establishmentId={establishmentId}
        year={year}
        today={todayInTunis()}
        calendars={catalog.schoolYears ?? []}
        takenLabels={ctx.years.map((y) => y.label)}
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
