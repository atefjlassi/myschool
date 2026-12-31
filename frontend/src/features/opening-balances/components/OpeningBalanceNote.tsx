'use client';

import { useTranslations } from 'next-intl';
import { buttonVariants } from '@/components/ui/button';
import { Amount } from '@/features/fees/components/bits';
import { LabelBadge, useStaffName } from '@/features/payments/components/bits';
import { dayText, ltr } from '@/features/payments/format';
import { Link } from '@/i18n/navigation';
import { formatDay } from '@/lib/dates';
import type { StudentOpeningBalance } from '../types';

/**
 * The opening balance on the pages of the student and of the family (F-110 AC-6, AC-11): a debt with its state,
 * or "Payé avant MySchool", with who entered it and when.
 */
export function OpeningBalanceNote({
  balance,
  editHref,
}: {
  balance: StudentOpeningBalance;
  /** For OWNER and DIRECTOR, on the page of the student. */
  editHref?: string;
}) {
  const t = useTranslations('openingBalances.where');
  const staffName = useStaffName();
  const debt = balance.kind === 'OWED';
  return (
    <div
      className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-y py-2.5"
      data-testid="opening-balance"
      data-kind={balance.kind}
    >
      <span className="flex min-w-0 flex-1 basis-60 flex-col">
        <strong className="font-medium">{t(debt ? 'name' : 'paidBefore')}</strong>
        <span className="text-sm text-muted-foreground">
          {debt && balance.dueDate && `${t('due', { date: dayText(balance.dueDate) })} · `}
          {t('recorded', {
            name: staffName(balance.recordedBy),
            date: ltr(formatDay(balance.recordedAt)),
          })}
        </span>
      </span>
      {balance.label && <LabelBadge label={balance.label} />}
      <strong className="font-medium">
        <Amount value={balance.amount} />
      </strong>
      {editHref && (
        <Link
          href={editHref}
          prefetch={false}
          className={buttonVariants({ variant: 'link', className: 'px-0' })}
          data-testid="opening-balance-edit"
        >
          {t('edit')}
        </Link>
      )}
    </div>
  );
}
