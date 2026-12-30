import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { DataList, DataRow } from '@/components/Facts';
import { formatDateTime, formatPlainDate } from '@/lib/dates';
import { StatusBadge } from './StatusBadge';
import type { OrganizationDetail } from './types';

/** Read-only organization info of the detail page. */
export function OrganizationDetails({ organization: o }: { organization: OrganizationDetail }) {
  const t = useTranslations('platform.detail');
  const locale = useLocale();
  const dash = '—';
  const rows: Array<{ label: string; value: ReactNode; ar?: boolean }> = [
    { label: t('fields.status'), value: <StatusBadge status={o.status} /> },
    { label: t('fields.slug'), value: <span className="font-mono">{o.slug}</span> },
    { label: t('fields.legalNameFr'), value: o.legalNameFr },
    { label: t('fields.legalNameAr'), value: o.legalNameAr ?? dash, ar: true },
    { label: t('fields.taxId'), value: o.taxId ?? dash },
    { label: t('fields.phone'), value: <span dir="ltr">{o.phone}</span> },
    { label: t('fields.email'), value: o.email ? <span dir="ltr">{o.email}</span> : dash },
    { label: t('fields.addressFr'), value: o.addressFr ?? dash },
    { label: t('fields.addressAr'), value: o.addressAr ?? dash, ar: true },
    { label: t('fields.students'), value: `${o.activeStudents} / ${o.planMaxStudents}` },
    { label: t('fields.planExpiresOn'), value: formatPlainDate(o.planExpiresOn, locale) },
    { label: t('fields.statusChangedAt'), value: formatDateTime(o.statusChangedAt, locale) },
    { label: t('fields.createdAt'), value: formatDateTime(o.createdAt, locale) },
  ];
  return (
    <DataList data-testid="organization-details">
      {rows.map((row) => (
        <DataRow key={row.label} label={row.label}>
          {row.ar ? (
            <bdi dir="rtl" lang="ar">
              {row.value}
            </bdi>
          ) : (
            row.value
          )}
        </DataRow>
      ))}
    </DataList>
  );
}
