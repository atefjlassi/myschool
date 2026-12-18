import { getLocale, getTranslations } from 'next-intl/server';
import { AcademicYearForm, type CopySource } from '@/features/setup/AcademicYearForm';
import { saveAcademicYear } from '@/features/setup/actions';
import { nameOf } from '@/features/setup/catalog-label';
import { currentYear } from '@/features/setup/current-year';
import { establishmentContext, listAcademicYears } from '@/features/setup/data';
import { StepHeader } from '@/features/setup/StepHeader';
import { previousHref } from '@/features/setup/steps';
import { todayInTunis } from '@/lib/dates';

/**
 * Step 3: the establishment's academic year and terms (AC-4). With ≥ 2 establishments, "Copier
 * depuis…" offers the other establishments' current years (AC-3), read with the caller's scope.
 */
export default async function AcademicYearStepPage({
  params,
}: PageProps<'/[locale]/setup/[establishmentId]/academic-year'>) {
  const { establishmentId } = await params;
  const ctx = await establishmentContext(establishmentId);
  const [t, locale] = await Promise.all([getTranslations('setup'), getLocale()]);
  const today = todayInTunis();
  const others = ctx.progress.establishments.filter((e) => e.establishmentId !== establishmentId);
  const copySources: CopySource[] = await Promise.all(
    others.map(async (e) => ({
      establishmentId: e.establishmentId,
      nameFr: e.nameFr,
      nameAr: e.nameAr,
      year: currentYear(await listAcademicYears(e.establishmentId), today),
    })),
  );
  return (
    <>
      <StepHeader
        context={nameOf(ctx.establishment, locale)}
        title={t('steps.ACADEMIC_YEAR')}
        description={t('academicYear.description')}
      />
      <AcademicYearForm
        tenantId={ctx.access.tenantId}
        mode="wizard"
        establishmentId={establishmentId}
        year={ctx.year}
        today={today}
        copySources={copySources}
        previousHref={previousHref(ctx.progress, { step: 'ACADEMIC_YEAR', establishmentId })}
        action={saveAcademicYear}
      />
    </>
  );
}
