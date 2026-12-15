import NextLink from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { formatDateTime, formatPlainDate } from '@/lib/dates';
import { StatusBadge } from './StatusBadge';
import type { OrganizationListItem } from './types';

/** AC-10: name, status, active / max students, plan expiry, creation date. */
export function OrganizationTable({
  organizations,
  basePath,
}: {
  organizations: OrganizationListItem[];
  basePath: string;
}) {
  const t = useTranslations('platform.organizations');
  const locale = useLocale();
  if (organizations.length === 0) {
    return (
      <p data-testid="organizations-empty" className="rounded-lg border bg-card p-4">
        {t('empty')}
      </p>
    );
  }
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table data-testid="organization-table" className="w-full text-sm">
        <thead className="bg-muted/50 text-start">
          <tr>
            <th className="px-3 py-2 text-start font-medium">{t('columns.name')}</th>
            <th className="px-3 py-2 text-start font-medium">{t('columns.status')}</th>
            <th className="px-3 py-2 text-end font-medium">{t('columns.students')}</th>
            <th className="px-3 py-2 text-start font-medium">{t('columns.expiresOn')}</th>
            <th className="px-3 py-2 text-start font-medium">{t('columns.createdAt')}</th>
          </tr>
        </thead>
        <tbody>
          {organizations.map((org) => (
            <tr key={org.id} data-testid={`organization-row-${org.slug}`} className="border-t">
              <td className="px-3 py-2">
                <NextLink
                  href={`${basePath}/${org.id}`}
                  className="font-medium underline-offset-4 hover:underline"
                >
                  {org.legalNameFr}
                </NextLink>
                {org.legalNameAr && (
                  <span dir="rtl" lang="ar" className="block text-muted-foreground">
                    {org.legalNameAr}
                  </span>
                )}
                <span className="block font-mono text-xs text-muted-foreground">{org.slug}</span>
              </td>
              <td className="px-3 py-2">
                <StatusBadge status={org.status} />
              </td>
              <td className="px-3 py-2 text-end tabular-nums">
                {org.activeStudents} / {org.planMaxStudents}
              </td>
              <td className="px-3 py-2">{formatPlainDate(org.planExpiresOn, locale)}</td>
              <td className="px-3 py-2">{formatDateTime(org.createdAt, locale)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
