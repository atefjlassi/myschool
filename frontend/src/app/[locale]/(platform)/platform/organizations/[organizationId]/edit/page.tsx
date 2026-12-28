import { notFound, redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { pageTitleClass } from '@/components/page-title-class';
import { PageBreadcrumb } from '@/components/PageBreadcrumb';
import { getOrganization, requirePlatformAdmin } from '@/features/platform/data';
import { OrganizationForm } from '@/features/platform/OrganizationForm';
import { organizationPath, ORGANIZATIONS_PATH } from '@/features/platform/paths';
import type { OrganizationFormValues } from '@/features/platform/schemas';
import type { OrganizationDetail } from '@/features/platform/types';
import { updateOrganization } from '../../actions';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function formValues(o: OrganizationDetail): OrganizationFormValues {
  const values: OrganizationFormValues = {
    legalNameFr: o.legalNameFr,
    legalNameAr: o.legalNameAr ?? '',
    taxId: o.taxId ?? '',
    phone: o.phone,
    email: o.email ?? '',
    addressFr: o.addressFr ?? '',
    addressAr: o.addressAr ?? '',
    planMaxStudents: String(o.planMaxStudents),
    planExpiresOn: o.planExpiresOn,
  };
  if (o.status === 'TRIAL') values.slug = o.slug;
  return values;
}

/** Edit legal info, contacts and plan (merge PATCH + version); slug only while TRIAL. */
export default async function EditOrganizationPage({
  params,
}: PageProps<'/[locale]/platform/organizations/[organizationId]/edit'>) {
  const { organizationId } = await params;
  if (!UUID.test(organizationId)) notFound();
  const session = await requirePlatformAdmin();
  const organization = await getOrganization(session, organizationId);
  if (!organization) notFound();
  // ARCHIVED is read-only (409 organization.readOnly): nothing to edit.
  if (organization.status === 'ARCHIVED') redirect(organizationPath(organizationId));
  const [t, tList] = await Promise.all([
    getTranslations('platform.form'),
    getTranslations('platform.organizations'),
  ]);
  const title = t('editTitle', { name: organization.legalNameFr });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <PageBreadcrumb
          parents={[
            { href: ORGANIZATIONS_PATH, label: tList('title') },
            { href: `${ORGANIZATIONS_PATH}/${organization.id}`, label: organization.legalNameFr },
          ]}
          current={title}
        />
        <h1 className={pageTitleClass}>{title}</h1>
      </div>
      <OrganizationForm
        action={updateOrganization.bind(null, organization.id)}
        mode="edit"
        defaults={formValues(organization)}
        version={organization.version}
        slugEditable={organization.status === 'TRIAL'}
        cancelHref={organizationPath(organization.id)}
      />
    </div>
  );
}
