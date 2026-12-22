import { getTranslations } from 'next-intl/server';
import { saveOrganizationProfile } from '@/features/setup/actions';
import { getOrganizationProfile, getSetupProgress, requireOwner } from '@/features/setup/data';
import { OrganizationProfileForm } from '@/features/setup/OrganizationProfileForm';
import { StepCard, WizardStepHeader } from '@/features/setup/StepHeader';

/** Step 1 (OWNER only): legal and contact information of the organization. */
export default async function OrganizationStepPage() {
  const { tenantId } = await requireOwner();
  const [profile, progress, t] = await Promise.all([
    getOrganizationProfile(),
    getSetupProgress(),
    getTranslations('setup'),
  ]);
  return (
    <>
      <WizardStepHeader
        progress={progress}
        step={{ step: 'ORGANIZATION' }}
        title={t('titles.ORGANIZATION')}
        description={t('organization.description')}
      />
      <StepCard>
        <OrganizationProfileForm
          profile={profile}
          tenantId={tenantId}
          mode="wizard"
          action={saveOrganizationProfile}
        />
      </StepCard>
    </>
  );
}
