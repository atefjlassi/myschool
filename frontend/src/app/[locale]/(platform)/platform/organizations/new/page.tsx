import { getTranslations } from 'next-intl/server';
import { requirePlatformAdmin } from '@/features/platform/data';
import { OrganizationForm } from '@/features/platform/OrganizationForm';
import { CONSOLE_ORGANIZATIONS } from '@/features/platform/paths';
import { addDays, todayInTunis } from '@/lib/dates';
import { createOrganization } from '../actions';

/** AC-1: create an organization (TRIAL, generated slug). Default plan: 1 year. */
export default async function NewOrganizationPage() {
  await requirePlatformAdmin();
  const t = await getTranslations('platform.form');
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">{t('createTitle')}</h1>
      <OrganizationForm
        action={createOrganization}
        mode="create"
        defaults={{ planExpiresOn: addDays(todayInTunis(), 365) }}
        cancelHref={CONSOLE_ORGANIZATIONS}
      />
    </div>
  );
}
