import { PencilIcon } from 'lucide-react';
import NextLink from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { pageTitleClass } from '@/components/page-title-class';
import { PageBreadcrumb } from '@/components/PageBreadcrumb';
import { OtherName, RecordHeader } from '@/components/RecordHeader';
import { Section, SectionColumns, SectionStack } from '@/components/Section';
import { buttonVariants } from '@/components/ui/button';
import { getOrganization, listInvitations, requirePlatformAdmin } from '@/features/platform/data';
import { InvitationsPanel } from '@/features/platform/InvitationsPanel';
import { OrganizationDetails } from '@/features/platform/OrganizationDetails';
import { CONSOLE_AUDIT, organizationPath, ORGANIZATIONS_PATH } from '@/features/platform/paths';
import { StatusActions } from '@/features/platform/StatusActions';
import {
  changeOrganizationStatus,
  inviteOwner,
  resendInvitation,
  revokeInvitation,
} from '../actions';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Organization detail: info, plan, status actions (AC-7), invitations (AC-2, AC-6). */
export default async function OrganizationPage({
  params,
}: PageProps<'/[locale]/platform/organizations/[organizationId]'>) {
  const { organizationId } = await params;
  if (!UUID.test(organizationId)) notFound();
  const session = await requirePlatformAdmin();
  const organization = await getOrganization(session, organizationId);
  if (!organization) notFound();
  const invitations = await listInvitations(session, organizationId);
  const [t, tList] = await Promise.all([
    getTranslations('platform.detail'),
    getTranslations('platform.organizations'),
  ]);
  const readOnly = organization.status === 'ARCHIVED';

  return (
    <div className="flex flex-col gap-8">
      <RecordHeader
        breadcrumb={
          <PageBreadcrumb
            parents={[{ href: ORGANIZATIONS_PATH, label: tList('title') }]}
            current={organization.legalNameFr}
          />
        }
        title={
          <h1 className={pageTitleClass} data-testid="organization-title">
            {organization.legalNameFr}
          </h1>
        }
        other={
          organization.legalNameAr && (
            <OtherName>
              <bdi dir="rtl" lang="ar">
                {organization.legalNameAr}
              </bdi>
            </OtherName>
          )
        }
        actions={
          <>
            <NextLink
              className={buttonVariants({ variant: 'outline' })}
              href={`${CONSOLE_AUDIT}?organizationId=${organization.id}`}
            >
              {t('audit')}
            </NextLink>
            {!readOnly && (
              <NextLink
                className={buttonVariants()}
                href={`${organizationPath(organization.id)}/edit`}
                data-testid="organization-edit"
              >
                <PencilIcon data-icon="inline-start" />
                {t('edit')}
              </NextLink>
            )}
          </>
        }
      />
      <SectionColumns className="border-t pt-8">
        <Section title={t('invitationsSection')}>
          <InvitationsPanel
            organizationId={organization.id}
            invitations={invitations.content}
            canInvite={organization.status === 'TRIAL' || organization.status === 'ACTIVE'}
            invite={inviteOwner.bind(null, organization.id)}
            resend={resendInvitation}
            revoke={revokeInvitation}
          />
        </Section>
        <SectionStack>
          <Section title={t('statusSection')}>
            <StatusActions
              organizationId={organization.id}
              status={organization.status}
              slug={organization.slug}
              version={organization.version}
              allowedTransitions={organization.allowedTransitions}
              action={changeOrganizationStatus}
            />
          </Section>
          <Section title={t('infoSection')}>
            <OrganizationDetails organization={organization} />
          </Section>
        </SectionStack>
      </SectionColumns>
    </div>
  );
}
