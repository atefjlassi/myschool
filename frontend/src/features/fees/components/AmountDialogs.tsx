'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { FieldText } from '@/components/FieldText';
import { FieldError } from '@/components/ui/field';
import { BalanceBox } from '@/features/payments/components/effect';
import { useSetupAction } from '@/features/setup/use-setup-action';
import {
  compareAmounts,
  editableAmount,
  formatMoney,
  isZero,
  parseAmount,
  subtractAmounts,
} from '@/lib/money';
import { monthName } from '../plan';
import { between, moneyOf, monthOf } from '../student';
import type { correctInstallment, setFirstMonth } from '../student-actions';
import type { Installment, StudentFeeRef } from '../types';
import { feeName, MonthSelect, Row } from './bits';
import { ReasonField } from './DiscountDialogs';
import { FeeFormDialog, StudentEffectBox, TotalRows, useStudentEffect } from './effect';

/**
 * "Corriger une échéance" (AC-40): a new amount, 0 included, and why. Below what is already paid, the
 * difference becomes credit; above, the rest is due (F-105 AC-33).
 */
export function CorrectDialog({
  tenantId,
  feeRef,
  installment,
  action,
  onClose,
  onDone,
}: {
  tenantId: string;
  feeRef: StudentFeeRef;
  installment: Installment;
  action: typeof correctInstallment;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('fees');
  const locale = useLocale();
  const [typed, setTyped] = useState(() => editableAmount(installment.amount));
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const { pending, failure, run } = useSetupAction();
  const amount = parseAmount(typed);
  const changed = amount !== installment.amount;
  const { received } = moneyOf(installment);
  const hasMoney = !isZero(received);
  const effect = useStudentEffect(
    feeRef,
    amount && changed ? { action: 'CORRECT', installmentId: installment.id, amount } : null,
    installment.version,
  );

  function submit() {
    setTouched(true);
    if (!amount) return document.getElementById('correct-amount')?.focus();
    if (!reason.trim()) return document.getElementById('correct-reason')?.focus();
    run(
      () =>
        action({
          tenantId,
          establishmentId: feeRef.establishmentId,
          installmentId: installment.id,
          version: installment.version,
          amount,
          reason,
        }),
      { onSuccess: onDone },
    );
  }

  return (
    <FeeFormDialog
      testId="correct-installment"
      title={t('correct.title')}
      description={t('correct.current', {
        fee: feeName({ nameFr: installment.feeNameFr, nameAr: installment.feeNameAr }, locale),
        month: monthName(monthOf(installment), locale),
        amount: formatMoney(installment.amount, locale),
      })}
      confirmLabel={t('correct.confirm')}
      pending={pending}
      // Nothing to correct while the amount is the same; a wrong one is said on click.
      blocked={!!amount && !effect.ok}
      dirty={changed || reason !== ''}
      failure={failure}
      knownFields={['reason']}
      onClose={onClose}
      onSubmit={submit}
    >
      <div className="flex flex-col gap-2">
        <FieldText
          id="correct-amount"
          label={t('correct.amount')}
          required
          dir="ltr"
          inputMode="decimal"
          autoComplete="off"
          value={typed}
          onValueChange={setTyped}
          aria-invalid={(touched && !amount) || undefined}
          aria-describedby={touched && !amount ? 'correct-amount-wrong' : undefined}
          data-testid="correct-amount"
        />
        {touched && !amount && (
          <FieldError id="correct-amount-wrong" role={undefined}>
            {t('amountError')}
          </FieldError>
        )}
      </div>
      <ReasonField
        id="correct-reason"
        value={reason}
        onChange={setReason}
        missing={touched && !reason.trim()}
        error={failure?.fieldErrors?.reason}
      />
      <StudentEffectBox state={effect}>
        {(e) => (
          <>
            <TotalRows effect={e} />
            {hasMoney && amount && (
              <>
                <Row label={t('correct.received')} testId="correct-received">
                  {formatMoney(received, locale)}
                </Row>
                {compareAmounts(amount, received) < 0 ? (
                  <Row label={t('correct.credit')} testId="correct-credit">
                    <strong className="font-medium">
                      {formatMoney(subtractAmounts(received, amount), locale)}
                    </strong>
                  </Row>
                ) : (
                  <Row label={t('correct.left')} testId="correct-left">
                    <strong className="font-medium">
                      {formatMoney(subtractAmounts(amount, received), locale)}
                    </strong>
                  </Row>
                )}
              </>
            )}
          </>
        )}
      </StudentEffectBox>
      {hasMoney && effect.ok && effect.effect?.balanceBefore && effect.effect.balanceAfter && (
        <BalanceBox
          before={effect.effect.balanceBefore}
          after={effect.effect.balanceAfter}
          toOtherFamily={effect.effect.creditToOtherFamily}
        />
      )}
      <p className="text-sm text-muted-foreground">{t('correct.keeps')}</p>
    </FeeFormDialog>
  );
}

/** "Premier mois facturé" (AC-14), not before the first month billed by the plan. */
export function FirstMonthDialog({
  tenantId,
  feeRef,
  name,
  version,
  current,
  billingStart,
  months,
  action,
  onClose,
  onDone,
}: {
  tenantId: string;
  feeRef: StudentFeeRef;
  name: string;
  /** Version of the fee file. */
  version: number;
  current: string;
  billingStart: string;
  months: string[];
  action: typeof setFirstMonth;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('fees');
  const [month, setMonth] = useState(current);
  const { pending, failure, run } = useSetupAction();
  const changed = month !== current;
  const effect = useStudentEffect(
    feeRef,
    changed ? { action: 'FIRST_MONTH', fromMonth: month } : null,
    version,
  );
  return (
    <FeeFormDialog
      testId="first-month"
      title={t('first.title')}
      confirmLabel={t('save')}
      pending={pending}
      blocked={!effect.ok}
      dirty={changed}
      failure={failure}
      knownFields={['month']}
      onClose={onClose}
      onSubmit={() =>
        run(() => action({ tenantId, ...feeRef, version, month }), { onSuccess: onDone })
      }
    >
      <MonthSelect
        id="first-month-from"
        label={t('first.from', { name })}
        value={month}
        months={between(months, billingStart)}
        onChange={setMonth}
        hint={t('first.help')}
        error={failure?.fieldErrors?.month}
      />
      <StudentEffectBox state={effect}>{(e) => <TotalRows effect={e} />}</StudentEffectBox>
    </FeeFormDialog>
  );
}
