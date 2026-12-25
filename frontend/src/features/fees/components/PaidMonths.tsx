'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { BalanceBox } from '@/features/payments/components/effect';
import { coverText, groupLines, installmentLine, severalYears } from '@/features/payments/format';
import type { AccountInstallment } from '@/features/payments/types';
import { formatMoney, subtractAmounts, sumAmounts } from '@/lib/money';
import { PAID_CHOICES, type PaidInstallmentsChoice, type StudentFeeEffect } from '../types';
import type { StudentEffect } from './effect';
import { Note } from './FeePlanView';

/** What to do with the months already paid, and whether the effect of that choice was shown. */
export type PaidChoice = { choice: PaidInstallmentsChoice; seen: boolean };
/** "Décider plus tard" first, so that nobody releases money by mistake (README, choice 8). */
export const DECIDE_LATER: PaidChoice = { choice: 'LATER', seen: false };

/** Keep or release is confirmed only once its effect is on the screen. */
export const paidBlocked = ({ choice, seen }: PaidChoice) => choice !== 'LATER' && !seen;

/** For the request and the effect; `LATER` is the default of the API. */
export const paidInput = ({ choice }: PaidChoice) =>
  choice === 'LATER' ? {} : { paidInstallmentsChoice: choice };

export type PaidField = { value: PaidChoice; onChange: (value: PaidChoice) => void };

const receivedOn = (i: AccountInstallment) => subtractAmounts(i.amount, i.left);

/**
 * In the dialogs that stop or change fees (F-105 AC-30, AC-31): the later months already paid or
 * covered, what OWNER or DIRECTOR does with them, and the balance of the family before and after.
 */
export function PaidMonths({
  state,
  canDecide,
  field: { value, onChange },
  newLevel = false,
}: {
  state: StudentEffect;
  /** OWNER or DIRECTOR of this school. A SECRETARY sees who will decide. */
  canDecide: boolean;
  field: PaidField;
  /** Released months take the new price instead of being cancelled. */
  newLevel?: boolean;
}) {
  const t = useTranslations('fees');
  const locale = useLocale();
  // Another choice asks again: the list and the buttons stay on the screen meanwhile.
  const [known, setKnown] = useState<StudentFeeEffect | null>(null);
  const settled = state.status === 'none' || state.status === 'invalid' || state.status === 'idle';
  const latest = state.effect ?? (settled ? null : known);
  if (latest !== known) setKnown(latest);

  useEffect(() => {
    if (value.seen !== state.ok) onChange({ ...value, seen: state.ok });
  }, [value, state.ok, onChange]);

  if (!latest || latest.blockedBy) return null;
  const paid = latest.paidInstallments ?? [];
  const withYear = severalYears(paid) || new Set(paid.map((i) => i.academicYearId)).size > 1;
  const { balanceBefore: before, balanceAfter: after } = latest;
  return (
    <>
      {paid.length > 0 && (
        <section data-testid="paid-months" className="flex flex-col gap-3 text-sm">
          <p>
            <span className="flex flex-wrap justify-between gap-x-4 font-semibold text-gray-800 dark:text-white/90">
              <span>{t('paid.amount')}</span>
              <span data-testid="paid-months-total">
                {formatMoney(sumAmounts(paid.map(receivedOn)), locale)}
              </span>
            </span>
            <span className="block text-gray-600 dark:text-gray-400" data-testid="paid-months-list">
              {coverText(
                groupLines(
                  paid.map((i) => installmentLine(i, receivedOn(i))),
                  locale,
                ),
                () => '',
                locale,
                withYear,
              )}
            </span>
          </p>
          {canDecide ? (
            <fieldset>
              <legend className="font-medium text-gray-700 dark:text-gray-300">
                {t('paid.question')}
              </legend>
              {PAID_CHOICES.map((choice) => {
                const help =
                  choice === 'KEEP'
                    ? newLevel && t('paid.help.KEEP_LEVEL')
                    : choice === 'RELEASE' && newLevel
                      ? t('paid.help.RELEASE_LEVEL')
                      : t(`paid.help.${choice}`);
                return (
                  <label key={choice} className="flex min-h-11 items-center gap-3 py-1">
                    <input
                      type="radio"
                      name="paid-months-choice"
                      className="size-4.5 shrink-0"
                      checked={value.choice === choice}
                      onChange={() => onChange({ choice, seen: false })}
                      data-testid={`paid-${choice}`}
                    />
                    <span>
                      {choice === 'RELEASE' && newLevel
                        ? t('paid.RELEASE_LEVEL')
                        : t(`paid.${choice}`)}
                      {help && <span className="text-gray-600 dark:text-gray-400"> ({help})</span>}
                    </span>
                  </label>
                );
              })}
            </fieldset>
          ) : (
            <Note testId="paid-months-direction">{t('paid.secretary')}</Note>
          )}
        </section>
      )}
      {before && after && (
        <BalanceBox
          before={before}
          after={after}
          toOtherFamily={latest.creditToOtherFamily}
          loading={state.status !== 'ready'}
        />
      )}
    </>
  );
}
