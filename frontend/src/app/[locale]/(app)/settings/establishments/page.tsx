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
  listEstablishments,
  requireSetupAccess,
} from '@/features/setup/data';
import { EstablishmentsManager } from '@/features/setup/EstablishmentsManager';
import { StepHeader } from '@/features/setup/StepHeader';

/**
 * Settings → Établissements (AC-9/AC-10): the caller's establishments (a DIRECTOR sees only
 * theirs, read-only identity); the owner adds, edits and deletes.
 */
export default async function EstablishmentsSettingsPage() {
  const { tenantId, isOwner } = await requireSetupAccess();
  const [establishments, catalog, profile, t] = await Promise.all([
    listEstablishments(),
    getCatalog(),
    getOrganizationProfile(),
    getTranslations('setup'),
  ]);
  return (
    <>
      <StepHeader title={t('steps.ESTABLISHMENTS')} />
      <EstablishmentsManager
        tenantId={tenantId}
        mode="settings"
        establishments={establishments}
        cycles={catalog.cycles}
        organization={{ legalNameFr: profile.legalNameFr, legalNameAr: profile.legalNameAr }}
        canManage={isOwner}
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
