'use client';

import { PlusIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { NavTabs } from '@/components/NavTabs';
import { PageHeader } from '@/components/PageHeader';
import { PageTitle } from '@/components/PageTitle';
import { buttonVariants } from '@/components/ui/button';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { useHydrated } from '@/components/use-hydrated';
import { pageHref } from '@/features/students/components/ListPager';
import { Link, useRouter } from '@/i18n/navigation';
import { newPaymentHref, paymentsParams } from '../links';
import type { MoneyOverview, PaymentsTab } from '../types';

export type SchoolOption = { id: string; label: string };

/** Select of the school when the user has several, its name otherwise. */
export function SchoolSelect({
  schools,
  schoolId,
  hrefOf,
}: {
  schools: SchoolOption[];
  schoolId: string;
  hrefOf: (id: string) => string;
}) {
  const t = useTranslations('payments');
  const router = useRouter();
  const hydrated = useHydrated();
  if (schools.length < 2) {
    return <span>{schools[0]?.label}</span>;
  }
  return (
    <NativeSelect
      aria-label={t('establishment')}
      value={schoolId}
      disabled={!hydrated}
      onChange={(e) => router.replace(hrefOf(e.target.value))}
      className="w-auto max-sm:w-full"
      data-testid="payments-establishment"
    >
      {schools.map((s) => (
        <NativeSelectOption key={s.id} value={s.id}>
          {s.label}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

const TABS: PaymentsTab[] = ['grid', 'late', 'cheques', 'payments', 'reversals', 'desk'];

/** Title, school, "Nouveau paiement" and the tabs of "Paiements": the three of F-106 come first. */
export function PaymentsHeader({
  tab,
  schools,
  schoolId,
  canRecord,
  overview = null,
}: {
  tab: PaymentsTab;
  schools: SchoolOption[];
  schoolId: string;
  canRecord: boolean;
  /** Late families and cheques to deposit; `null`: not loaded. */
  overview?: MoneyOverview | null;
}) {
  const t = useTranslations('payments');
  const counts: Partial<Record<PaymentsTab, number>> = overview
    ? {
        late: overview.lateFamilies,
        cheques: overview.cheques.find((c) => c.group === 'TO_DEPOSIT')?.count,
      }
    : {};
  const hrefOf = (id: string, to: PaymentsTab) => pageHref('/payments', paymentsParams(id, to), 0);
  return (
    <>
      <PageHeader>
        <PageTitle testId="payments-title">{t('title')}</PageTitle>
        <div className="flex flex-wrap items-center gap-2 max-sm:w-full">
          <SchoolSelect schools={schools} schoolId={schoolId} hrefOf={(id) => hrefOf(id, tab)} />
          {canRecord && (
            <Link
              href={newPaymentHref(schoolId)}
              prefetch={false}
              className={buttonVariants({ className: 'max-sm:w-full' })}
              data-testid="payment-new"
            >
              <PlusIcon data-icon="inline-start" />
              {t('new')}
            </Link>
          )}
        </div>
      </PageHeader>
      <NavTabs
        label={t('tabs.label')}
        scroll={false}
        prefetch={false}
        tabs={TABS.map((key) => ({
          label: t(`tabs.${key}`),
          href: hrefOf(schoolId, key),
          testId: `tab-${key}`,
          current: key === tab,
          count: counts[key],
          attention: true,
        }))}
      />
    </>
  );
}
