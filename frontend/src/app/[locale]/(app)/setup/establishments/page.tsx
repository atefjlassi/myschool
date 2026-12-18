import { getTranslations } from 'next-intl/server';
import {
  completeStep,
  createEstablishments,
  deleteEstablishment,
  updateEstablishment,
} from '@/features/setup/actions';
import {
  getCatalog,
  getOrganizationProfile,
  getSetupProgress,
  listEstablishments,
  requireOwner,
} from '@/features/setup/data';
import { EstablishmentsManager } from '@/features/setup/EstablishmentsManager';
import { StepHeader } from '@/features/setup/StepHeader';
import { previousHref } from '@/features/setup/steps';

/** Step 2 (OWNER only): one or more establishments (AC-2, Decision 1). */
export default async function EstablishmentsStepPage() {
  const { tenantId } = await requireOwner();
  const [establishments, catalog, profile, progress, t] = await Promise.all([
    listEstablishments(),
    getCatalog(),
    getOrganizationProfile(),
    getSetupProgress(),
    getTranslations('setup'),
  ]);
  return (
    <>
      <StepHeader title={t('steps.ESTABLISHMENTS')} description={t('establishments.description')} />
      <EstablishmentsManager
        tenantId={tenantId}
        mode="wizard"
        establishments={establishments}
        cycles={catalog.cycles}
        organization={{ legalNameFr: profile.legalNameFr, legalNameAr: profile.legalNameAr }}
        canManage
        previousHref={previousHref(progress, { step: 'ESTABLISHMENTS' })}
        actions={{
          create: createEstablishments,
          update: updateEstablishment,
          remove: deleteEstablishment,
          complete: completeStep,
        }}
      />
    </>
  );
}
