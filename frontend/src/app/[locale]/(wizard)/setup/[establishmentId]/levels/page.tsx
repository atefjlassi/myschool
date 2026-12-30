import { redirect } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { saveOfferedLevels } from '@/features/setup/actions';
import {
  establishmentContext,
  getCatalog,
  listOfferedLevels,
  listSchoolClasses,
} from '@/features/setup/data';
import { LevelsPicker } from '@/features/setup/LevelsPicker';
import { StepBody, WizardStepHeader } from '@/features/setup/StepHeader';
import { previousHref, stepHref } from '@/features/setup/steps';

/** Step 4: levels and sections offered in the current year (AC-5, AC-6, AC-8a). */
export default async function LevelsStepPage({
  params,
}: PageProps<'/[locale]/setup/[establishmentId]/levels'>) {
  const { establishmentId } = await params;
  const ctx = await establishmentContext(establishmentId);
  const locale = await getLocale();
  // Design §8.2: no current year yet → its step first.
  if (!ctx.year) redirect(`/${locale}${stepHref({ step: 'ACADEMIC_YEAR', establishmentId })}`);
  const year = ctx.year;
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
      <WizardStepHeader
        progress={ctx.progress}
        step={{ step: 'LEVELS', establishmentId }}
        title={t('titles.LEVELS')}
        description={t('levels.description')}
      />
      <StepBody>
        <LevelsPicker
          tenantId={ctx.access.tenantId}
          mode="wizard"
          establishmentId={establishmentId}
          academicYearId={year.id}
          catalog={catalog}
          cycles={ctx.establishment.cycles}
          offered={offered}
          classCounts={classCounts}
          previousHref={previousHref(ctx.progress, { step: 'LEVELS', establishmentId })}
          action={saveOfferedLevels}
        />
      </StepBody>
    </>
  );
}
