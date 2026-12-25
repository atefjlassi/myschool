'use client';

import { PlusIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { PageTitle } from '@/components/PageTitle';
import { buttonVariants } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
import { useHydrated } from '@/components/use-hydrated';
import { pageHref } from '@/features/students/components/ListPager';
import { ListTabs } from '@/features/students/components/ListTabs';
import { Link, useRouter } from '@/i18n/navigation';
import { newPaymentHref, paymentsParams } from '../links';
import type { PaymentsTab } from '../types';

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
    return <span className="text-gray-600 dark:text-gray-400">{schools[0]?.label}</span>;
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
        <option key={s.id} value={s.id}>
          {s.label}
        </option>
      ))}
    </NativeSelect>
  );
}

const TABS: PaymentsTab[] = ['payments', 'reversals', 'desk'];

/** Title, school, "Nouveau paiement" and the three tabs of "Paiements" (README, choice 1). */
export function PaymentsHeader({
  tab,
  schools,
  schoolId,
  canRecord,
}: {
  tab: PaymentsTab;
  schools: SchoolOption[];
  schoolId: string;
  canRecord: boolean;
}) {
  const t = useTranslations('payments');
  const hrefOf = (id: string, to: PaymentsTab) => pageHref('/payments', paymentsParams(id, to), 0);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle testId="payments-title">{t('title')}</PageTitle>
        <div className="flex flex-wrap items-center gap-2.5 max-sm:w-full">
          <SchoolSelect schools={schools} schoolId={schoolId} hrefOf={(id) => hrefOf(id, tab)} />
          {canRecord && (
            <Link
              href={newPaymentHref(schoolId)}
              prefetch={false}
              className={buttonVariants({ className: 'h-11 max-sm:w-full' })}
              data-testid="payment-new"
            >
              <PlusIcon />
              {t('new')}
            </Link>
          )}
        </div>
      </div>
      <ListTabs
        label={t('tabs.label')}
        current={tab}
        tabs={TABS.map((key) => ({
          key,
          label: t(`tabs.${key}`),
          href: hrefOf(schoolId, key),
        }))}
      />
    </>
  );
}
