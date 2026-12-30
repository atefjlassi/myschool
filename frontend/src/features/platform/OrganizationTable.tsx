import NextLink from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { EmptyState } from '@/components/EmptyState';
import { TableFrame } from '@/components/TableFrame';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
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
    return <EmptyState testId="organizations-empty" title={t('empty')} />;
  }
  return (
    <TableFrame>
      <Table data-testid="organization-table">
        <TableHeader>
          <TableRow>
            <TableHead>{t('columns.name')}</TableHead>
            <TableHead>{t('columns.status')}</TableHead>
            <TableHead className="text-end">{t('columns.students')}</TableHead>
            <TableHead>{t('columns.expiresOn')}</TableHead>
            <TableHead>{t('columns.createdAt')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {organizations.map((org) => (
            <TableRow key={org.id} data-testid={`organization-row-${org.slug}`}>
              <TableCell className="min-w-44">
                <NextLink
                  href={`${basePath}/${org.id}`}
                  className="text-base font-medium underline-offset-4 hover:underline"
                >
                  {org.legalNameFr}
                </NextLink>
                {org.legalNameAr && (
                  <span className="block text-muted-foreground">
                    <bdi dir="rtl" lang="ar">
                      {org.legalNameAr}
                    </bdi>
                  </span>
                )}
                <span className="block font-mono text-xs text-muted-foreground">{org.slug}</span>
              </TableCell>
              <TableCell>
                <StatusBadge status={org.status} />
              </TableCell>
              <TableCell className="text-end tabular-nums">
                {org.activeStudents} / {org.planMaxStudents}
              </TableCell>
              <TableCell>{formatPlainDate(org.planExpiresOn, locale)}</TableCell>
              <TableCell>{formatDateTime(org.createdAt, locale)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableFrame>
  );
}
