import { getTranslations } from 'next-intl/server';
import { saveOrganizationProfile } from '@/features/setup/actions';
import { getOrganizationProfile, requireOwner } from '@/features/setup/data';
import { OrganizationProfileForm } from '@/features/setup/OrganizationProfileForm';
import { StepHeader } from '@/features/setup/StepHeader';

/** Step 1 (OWNER only): legal and contact information of the organization. */
export default async function OrganizationStepPage() {
  const { tenantId } = await requireOwner();
  const [profile, t] = await Promise.all([getOrganizationProfile(), getTranslations('setup')]);
  return (
    <>
      <StepHeader title={t('steps.ORGANIZATION')} description={t('organization.description')} />
      <OrganizationProfileForm
        profile={profile}
        tenantId={tenantId}
        mode="wizard"
        action={saveOrganizationProfile}
      />
    </>
  );
}
