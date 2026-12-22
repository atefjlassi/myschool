import { getTranslations } from 'next-intl/server';
import { getAcademicOverview } from '@/features/home/data';
import { finishSetup } from '@/features/setup/actions';
import {
  getOrganizationProfile,
  getSetupProgress,
  listEstablishments,
  listSchoolServices,
  requireSetupAccess,
} from '@/features/setup/data';
import { SetupSummary, type SummaryRow } from '@/features/setup/SetupSummary';
import { StepCard, WizardStepHeader } from '@/features/setup/StepHeader';
import { missingSteps, previousHref } from '@/features/setup/steps';

/** Last step: summary per establishment, next actions and (owner) "Terminer la configuration". */
export default async function DoneStepPage() {
  const { session, tenantId, isOwner } = await requireSetupAccess();
  const [progress, overview, establishments, profile, t] = await Promise.all([
    getSetupProgress(),
    getAcademicOverview(session),
    listEstablishments(),
    getOrganizationProfile(),
    getTranslations('setup'),
  ]);
  const rows: SummaryRow[] = await Promise.all(
    overview.establishments.map(async (e) => ({
      establishmentId: e.establishmentId,
      yearLabel: e.academicYearLabel ?? null,
      levels: e.offeredLevelCount,
      classes: e.activeClassCount,
      services: (await listSchoolServices(e.establishmentId)).filter((s) => s.active).length,
    })),
  );
  const documentGaps = [
    ...(profile.legalNameAr ? [] : [t('done.gapLegalName')]),
    ...establishments
      .filter((e) => !e.nameAr)
      .map((e) => t('done.gapEstablishment', { name: e.nameFr })),
    ...establishments
      .filter((e) => !e.directorNameAr)
      .map((e) => t('done.gapDirector', { name: e.nameFr })),
  ];
  const ready = progress.completed || missingSteps(progress).length === 0;
  return (
    <>
      {isOwner ? (
        <WizardStepHeader
          progress={progress}
          step={{ step: 'DONE' }}
          title={ready ? t('titles.DONE') : t('titles.NOT_DONE')}
          description={ready ? t('done.description') : undefined}
        />
      ) : (
        <h1 className="sr-only">{t('steps.DONE')}</h1>
      )}
      <StepCard>
        <SetupSummary
          tenantId={tenantId}
          progress={progress}
          rows={rows}
          documentGaps={documentGaps}
          isOwner={isOwner}
          previousHref={previousHref(progress, { step: 'DONE' })}
          action={finishSetup}
        />
      </StepCard>
    </>
  );
}
