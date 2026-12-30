import { PlusIcon } from 'lucide-react';
import NextLink from 'next/link';
import { getTranslations } from 'next-intl/server';
import { pageTitleClass } from '@/components/page-title-class';
import { PageHeader } from '@/components/PageHeader';
import { buttonVariants } from '@/components/ui/button';
import { listOrganizations, requirePlatformAdmin } from '@/features/platform/data';
import { OrganizationFilters } from '@/features/platform/OrganizationFilters';
import { OrganizationTable } from '@/features/platform/OrganizationTable';
import { Pager } from '@/features/platform/Pager';
import { CONSOLE_ORGANIZATIONS } from '@/features/platform/paths';
import { parseOrganizationQuery, withPage } from '@/features/platform/schemas';

/** AC-10: organizations with status filter, search, sort and pagination (state in the URL). */
export default async function OrganizationsPage({
  searchParams,
}: PageProps<'/[locale]/platform/organizations'>) {
  const session = await requirePlatformAdmin();
  const query = parseOrganizationQuery(await searchParams);
  const result = await listOrganizations(session, query);
  const t = await getTranslations('platform.organizations');
  const params = { status: query.status, q: query.q, sort: query.sort };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader>
        <h1 className={pageTitleClass}>{t('title')}</h1>
        <NextLink
          className={buttonVariants()}
          href={`${CONSOLE_ORGANIZATIONS}/new`}
          data-testid="organization-new"
        >
          <PlusIcon data-icon="inline-start" />
          {t('new')}
        </NextLink>
      </PageHeader>
      <OrganizationFilters query={query} basePath={CONSOLE_ORGANIZATIONS} />
      <p className="border-t pt-6 text-muted-foreground" data-testid="organization-count">
        {t('count', { count: result.page.totalElements })}
      </p>
      <OrganizationTable organizations={result.content} basePath={CONSOLE_ORGANIZATIONS} />
      <Pager
        page={result.page}
        hrefs={{
          prev: withPage(CONSOLE_ORGANIZATIONS, params, result.page.number - 1),
          next: withPage(CONSOLE_ORGANIZATIONS, params, result.page.number + 1),
        }}
      />
    </div>
  );
}
