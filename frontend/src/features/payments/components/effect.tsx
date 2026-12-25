'use client';

import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useBff } from '@/features/enrollment/use-bff';
import { ActionErrorMessage } from '@/features/platform/ActionErrorMessage';
import { monthOf } from '@/features/fees/student';
import { formatMoney } from '@/lib/money';
import { amountText, dayText, groupLines, installmentLine, severalYears } from '../format';
import type {
  AccountStudent,
  FamilyBalance,
  InstallmentLabel,
  PaymentEffect,
  PaymentEffectRequest,
} from '../types';
import { GroupRow, LabelBadge, useFirstNames } from './bits';

export type MoneyEffect = {
  status: 'idle' | 'loading' | 'failed' | 'expired' | 'ready';
  effect: PaymentEffect | null;
  retry: () => void;
  /** Calculated and not refused: the button of the dialog waits for it. */
  ok: boolean;
};

/** Asks what a money action would do while its dialog is open; `null` = nothing to ask yet. */
export function useMoneyEffect(
  establishmentId: string,
  request: PaymentEffectRequest | null,
  /** Of what is changed: somebody else changed it, so the effect is asked again. */
  version: number | string = 0,
): MoneyEffect {
  const [attempt, setAttempt] = useState(0);
  const answer = useBff<PaymentEffect>(
    '/bff/payment-effects',
    request && { establishmentId, request },
    { delay: 250, reloadKey: `${attempt}/${version}` },
  );
  const retry = () => setAttempt((n) => n + 1);
  if (answer.status !== 'ready') {
    const status = answer.status === 'error' ? 'failed' : answer.status;
    return { status, effect: null, retry, ok: false };
  }
  return { status: 'ready', effect: answer.data, retry, ok: !answer.data.blockedBy };
}

function Box({
  title,
  testId,
  status,
  children,
}: {
  title: string;
  testId: string;
  status?: string;
  children: ReactNode;
}) {
  return (
    <section
      data-testid={testId}
      data-status={status}
      className="overflow-hidden rounded-xl border border-gray-200 text-sm dark:border-gray-800"
    >
      <h3 className="border-b border-gray-200 bg-gray-50 px-3.5 py-2 font-semibold text-gray-800 dark:border-gray-800 dark:bg-white/3 dark:text-white/90">
        {title}
      </h3>
      <div className="px-3.5 py-1">{children}</div>
    </section>
  );
}

/** Paid, covered, left and credit, before and after (README, choice 7). */
export function BalanceChange({ before, after }: { before: FamilyBalance; after: FamilyBalance }) {
  const t = useTranslations('payments');
  const rows = [
    ['paid', t('balance.paid')],
    ['covered', t('effect.covered')],
    ['left', t('balance.left')],
    ['credit', t('balance.credit')],
  ] as const;
  return (
    <dl>
      {rows.map(([key, label]) => (
        <div
          key={key}
          className="flex flex-wrap justify-between gap-x-3 border-b border-gray-100 py-2 last:border-0 dark:border-gray-800"
        >
          <dt className="text-gray-600 dark:text-gray-400">{label}</dt>
          <dd className="text-gray-800 dark:text-white/90" data-testid={`effect-${key}`}>
            {before[key] === after[key] ? (
              t.rich('effect.unchanged', {
                amount: amountText(before[key]),
                s: (chunks) => <span className="meta-line">{chunks}</span>,
              })
            ) : (
              <FromTo from={before[key]} to={after[key]} />
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * AC-35: installments paid by another family, before the student changed family. Their money goes
 * back to that family. No name: the user may not be allowed to see it.
 */
function OtherFamilyCredit({ amount }: { amount?: string | null }) {
  const t = useTranslations('payments');
  const locale = useLocale();
  if (!amount) return null;
  return (
    <p
      className="border-t border-gray-100 py-2 font-medium text-gray-800 dark:border-gray-800 dark:text-white/90"
      data-testid="credit-other-family"
    >
      {t('effect.otherFamily', { amount: formatMoney(amount, locale) })}
    </p>
  );
}

/** The same in its box, for the dialogs of the fees (screen 8a). */
export function BalanceBox({
  before,
  after,
  toOtherFamily,
  loading = false,
}: {
  before: FamilyBalance;
  after: FamilyBalance;
  /** `creditToOtherFamily`: not in `after`. */
  toOtherFamily?: string | null;
  /** Asked again: the amounts on the screen are those of the last question. */
  loading?: boolean;
}) {
  const t = useTranslations('payments');
  return (
    <div aria-live="polite">
      <Box title={t('effect.title')} testId="money-effect" status={loading ? 'loading' : 'ready'}>
        {loading ? (
          <p className="py-2">{t('effect.loading')}</p>
        ) : (
          <>
            <BalanceChange before={before} after={after} />
            <OtherFamilyCredit amount={toOtherFamily} />
          </>
        )}
      </Box>
    </div>
  );
}

export function FromTo({ from, to }: { from: string; to: string }) {
  const t = useTranslations('payments');
  return t.rich('sharing.change', {
    from: amountText(from),
    to: amountText(to),
    b: (chunks) => <strong className="font-semibold">{chunks}</strong>,
  });
}

/** "En retard" wins over the others: the month needs money first. */
const URGENCY: InstallmentLabel[] = [
  'LATE',
  'PARTIAL',
  'UPCOMING',
  'COVERED_BY_BOTH',
  'COVERED_BY_CHEQUE',
  'COVERED_BY_BILL',
  'PAID',
];

/** Installments of an effect, by month and child. */
export function EffectLines({
  title,
  lines,
  students,
  labels = false,
  testId,
}: {
  title: string;
  lines: PaymentEffect['dueAgain'];
  students: readonly AccountStudent[];
  /** Show the label the installment gets. */
  labels?: boolean;
  testId: string;
}) {
  const locale = useLocale();
  const nameOf = useFirstNames(students);
  if (lines.length === 0) return null;
  const withYear = severalYears(lines.map((l) => l.installment));
  const groups = groupLines(
    lines.map((l) => installmentLine(l.installment, l.amount)),
    locale,
  );
  const labelOf = (month: string, studentId: string) => {
    const mine = lines
      .map((l) => l.installment)
      .filter((i) => monthOf(i) === month && i.studentId === studentId);
    return URGENCY.find((u) => mine.some((i) => i.label === u));
  };
  return (
    <Box title={title} testId={testId}>
      <ul>
        {groups.map((g) => {
          const label = labels && labelOf(g.month, g.studentId);
          return (
            <GroupRow
              key={g.key}
              group={labels ? { ...g, partOf: null } : g}
              name={nameOf(g.studentId)}
              withYear={withYear}
              extra={
                labels && (
                  <>
                    <span className="meta-line">({dayText(g.dueDate)})</span>
                    {label && <LabelBadge label={label} />}
                  </>
                )
              }
            />
          );
        })}
      </ul>
    </Box>
  );
}

/** Loading, failure, refusal, or what the action does. */
export function MoneyEffectBox({
  state,
  students,
  linesTitle,
  linesOf = 'dueAgain',
}: {
  state: MoneyEffect;
  students: readonly AccountStudent[];
  linesTitle?: string;
  linesOf?: 'dueAgain' | 'pays';
}) {
  const t = useTranslations('payments');
  if (state.status === 'idle') return null;
  const { effect } = state;
  if (effect?.blockedBy) {
    return <ActionErrorMessage code={effect.blockedBy} testId="effect-blocked" />;
  }
  return (
    <div className="flex flex-col gap-3" aria-live="polite">
      {effect && (
        <EffectLines
          title={linesTitle ?? t('effect.dueAgain')}
          lines={effect[linesOf]}
          students={students}
          labels={linesOf === 'dueAgain'}
          testId="effect-lines"
        />
      )}
      <Box title={t('effect.title')} testId="money-effect" status={state.status}>
        {state.status === 'loading' && <p className="py-2">{t('effect.loading')}</p>}
        {state.status === 'expired' && (
          <p role="alert" className="py-2 text-red-600 dark:text-red-400">
            {t('effect.expired')}
          </p>
        )}
        {state.status === 'failed' && (
          <div className="flex flex-wrap items-center gap-3 py-2">
            <p role="alert" className="text-red-600 dark:text-red-400">
              {t('effect.failed')}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="max-md:h-11"
              onClick={state.retry}
            >
              {t('retry')}
            </Button>
          </div>
        )}
        {effect && (
          <>
            <BalanceChange before={effect.balanceBefore} after={effect.balanceAfter} />
            <OtherFamilyCredit amount={effect.creditToOtherFamily} />
          </>
        )}
      </Box>
    </div>
  );
}
