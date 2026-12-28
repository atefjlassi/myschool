import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Amount } from '@/features/fees/components/bits';
import { isZero } from '@/lib/money';
import { cn } from '@/lib/utils';
import type { FamilyBalance } from '../types';

/**
 * Paid, covered, left and credit (F-105 AC-17). "Covered" is never added to "paid". The credit is
 * always that of the family, also on the page of a student.
 */
export function BalanceStats({
  balance,
  leftLabel,
  testId,
}: {
  balance: Pick<FamilyBalance, 'paid' | 'covered' | 'left' | 'credit'>;
  leftLabel?: ReactNode;
  testId: string;
}) {
  const t = useTranslations('payments');
  const stats = [
    ['paid', t('balance.paid')],
    ['covered', t('balance.covered')],
    ['left', leftLabel ?? t('balance.left')],
    ['credit', t('balance.familyCredit')],
  ] as const;
  return (
    <dl className="grid grid-cols-2 gap-x-8 gap-y-3 sm:flex sm:flex-wrap" data-testid={testId}>
      {stats.map(([key, label]) => (
        <div key={key} className="flex min-w-0 flex-col justify-between">
          <dt className="text-muted-foreground">{label}</dt>
          <dd
            className={cn(
              'text-base font-medium',
              isZero(balance[key]) && 'font-normal text-muted-foreground',
            )}
            data-testid={`${testId}-${key}`}
          >
            <Amount value={balance[key]} />
          </dd>
        </div>
      ))}
    </dl>
  );
}
