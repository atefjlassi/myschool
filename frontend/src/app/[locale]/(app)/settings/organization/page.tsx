import { getTranslations } from 'next-intl/server';
import { saveOrganizationProfile } from '@/features/setup/actions';
import { getOrganizationProfile, requireOwner } from '@/features/setup/data';
import { OrganizationProfileForm } from '@/features/setup/OrganizationProfileForm';
import { StepBody, StepHeader } from '@/features/setup/StepHeader';

/** Settings → Organisation (OWNER only, AC-9/AC-10). */
export default async function OrganizationSettingsPage() {
  const { tenantId } = await requireOwner();
  const [profile, t] = await Promise.all([getOrganizationProfile(), getTranslations('setup')]);
  return (
    <>
      <StepHeader title={t('steps.ORGANIZATION')} description={t('organization.description')} />
      <StepBody>
        <OrganizationProfileForm
          profile={profile}
          tenantId={tenantId}
          mode="settings"
          action={saveOrganizationProfile}
        />
      </StepBody>
    </>
  );
}
