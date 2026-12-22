import { getTranslations } from 'next-intl/server';
import { AcademicYearForm, type YearSource } from '@/features/setup/AcademicYearForm';
import { saveAcademicYear } from '@/features/setup/actions';
import { currentYear } from '@/features/setup/current-year';
import { establishmentContext, getCatalog, listAcademicYears } from '@/features/setup/data';
import { StepCard, WizardStepHeader } from '@/features/setup/StepHeader';
import { previousHref } from '@/features/setup/steps';
import type { SetupProgress } from '@/features/setup/types';
import { todayInTunis } from '@/lib/dates';

/**
 * Step 3: the establishment's academic year and terms (AC-3a, AC-4). A new year starts from the
 * dates of the establishment configured before this one, otherwise from the national calendar.
 */
export default async function AcademicYearStepPage({
  params,
}: PageProps<'/[locale]/setup/[establishmentId]/academic-year'>) {
  const { establishmentId } = await params;
  const ctx = await establishmentContext(establishmentId);
  const today = todayInTunis();
  const [t, catalog, source] = await Promise.all([
    getTranslations('setup'),
    getCatalog(),
    ctx.year ? null : previousYear(ctx.progress, establishmentId, today),
  ]);
  return (
    <>
      <WizardStepHeader
        progress={ctx.progress}
        step={{ step: 'ACADEMIC_YEAR', establishmentId }}
        title={t('titles.ACADEMIC_YEAR')}
        description={t('academicYear.description')}
      />
      <StepCard>
        <AcademicYearForm
          tenantId={ctx.access.tenantId}
          mode="wizard"
          establishmentId={establishmentId}
          year={ctx.year}
          today={today}
          calendars={catalog.schoolYears ?? []}
          source={source}
          previousHref={previousHref(ctx.progress, { step: 'ACADEMIC_YEAR', establishmentId })}
          action={saveAcademicYear}
        />
      </StepCard>
    </>
  );
}

/** The nearest establishment before this one (wizard order) that has a year; else any other. */
async function previousYear(
  progress: SetupProgress,
  establishmentId: string,
  today: string,
): Promise<YearSource | null> {
  const all = progress.establishments;
  const index = all.findIndex((e) => e.establishmentId === establishmentId);
  for (const e of [...all.slice(0, index).reverse(), ...all.slice(index + 1)]) {
    const year = currentYear(await listAcademicYears(e.establishmentId), today);
    if (year) return { nameFr: e.nameFr, nameAr: e.nameAr, year };
  }
  return null;
}
