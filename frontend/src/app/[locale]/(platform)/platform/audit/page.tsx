import { getTranslations } from 'next-intl/server';
import { pageTitleClass } from '@/components/page-title-class';
import { PageHeader } from '@/components/PageHeader';
import { AuditFilters } from '@/features/platform/AuditFilters';
import { AuditTable } from '@/features/platform/AuditTable';
import { listAuditEvents, listOrganizations, requirePlatformAdmin } from '@/features/platform/data';
import { Pager } from '@/features/platform/Pager';
import { CONSOLE_AUDIT } from '@/features/platform/paths';
import { auditQueryOf, parseAuditFilters, withPage } from '@/features/platform/schemas';

/** AC-21: platform audit log, newest first, filters in the URL, paginated. */
export default async function AuditPage({ searchParams }: PageProps<'/[locale]/platform/audit'>) {
  const session = await requirePlatformAdmin();
  const filters = parseAuditFilters(await searchParams);
  const [events, organizations] = await Promise.all([
    listAuditEvents(session, auditQueryOf(filters)),
    listOrganizations(session, {
      status: [],
      q: null,
      page: 0,
      size: 100,
      sort: 'legalNameFr,asc',
    }),
  ]);
  const t = await getTranslations('platform.audit');
  const params = {
    organizationId: filters.organizationId,
    action: filters.action,
    from: filters.fromDate,
    to: filters.toDate,
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader>
        <div className="flex flex-col gap-1">
          <h1 className={pageTitleClass}>{t('title')}</h1>
          <p className="text-sm text-muted-foreground">{t('description')}</p>
        </div>
      </PageHeader>
      <AuditFilters
        filters={filters}
        organizations={organizations.content}
        basePath={CONSOLE_AUDIT}
      />
      <AuditTable events={events.content} />
      <Pager
        page={events.page}
        hrefs={{
          prev: withPage(CONSOLE_AUDIT, params, events.page.number - 1),
          next: withPage(CONSOLE_AUDIT, params, events.page.number + 1),
        }}
      />
    </div>
  );
}
