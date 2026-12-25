import { useTranslations } from 'next-intl';
import { Amount } from '@/features/fees/components/bits';
import type { FamilyBalance } from '../types';

/**
 * Paid, covered, left and credit (F-105 AC-17). "Covered" is never added to "paid". The credit is
 * always that of the family, also on the page of a student.
 */
export function BalanceStats({
  balance,
  testId,
}: {
  balance: Pick<FamilyBalance, 'paid' | 'covered' | 'left' | 'credit'>;
  testId: string;
}) {
  const t = useTranslations('payments');
  const stats = [
    ['paid', t('balance.paid')],
    ['covered', t('balance.covered')],
    ['left', t('balance.left')],
    ['credit', t('balance.familyCredit')],
  ] as const;
  return (
    <dl className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4" data-testid={testId}>
      {stats.map(([key, label]) => (
        <div
          key={key}
          className="flex min-w-0 flex-col justify-between rounded-2xl border border-gray-200 bg-white px-4 py-3.5 shadow-theme-xs sm:px-5 sm:py-4 dark:border-gray-800 dark:bg-white/3"
        >
          <dt className="text-sm text-gray-600 dark:text-gray-400">{label}</dt>
          <dd
            className="text-xl font-semibold text-gray-800 sm:text-2xl dark:text-white/90"
            data-testid={`${testId}-${key}`}
          >
            <Amount value={balance[key]} />
          </dd>
        </div>
      ))}
    </dl>
  );
}
