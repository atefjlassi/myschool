import { getTranslations } from 'next-intl/server';
import { pageTitleClass } from '@/components/page-title-class';
import { PageBreadcrumb } from '@/components/PageBreadcrumb';
import { requirePlatformAdmin } from '@/features/platform/data';
import { OrganizationForm } from '@/features/platform/OrganizationForm';
import { CONSOLE_ORGANIZATIONS, ORGANIZATIONS_PATH } from '@/features/platform/paths';
import { addDays, todayInTunis } from '@/lib/dates';
import { createOrganization } from '../actions';

/** AC-1: create an organization (TRIAL, generated slug). Default plan: 1 year. */
export default async function NewOrganizationPage() {
  await requirePlatformAdmin();
  const [t, tList] = await Promise.all([
    getTranslations('platform.form'),
    getTranslations('platform.organizations'),
  ]);
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <PageBreadcrumb
          parents={[{ href: ORGANIZATIONS_PATH, label: tList('title') }]}
          current={t('createTitle')}
        />
        <h1 className={pageTitleClass}>{t('createTitle')}</h1>
      </div>
      <OrganizationForm
        action={createOrganization}
        mode="create"
        defaults={{ planExpiresOn: addDays(todayInTunis(), 365) }}
        cancelHref={CONSOLE_ORGANIZATIONS}
      />
    </div>
  );
}
