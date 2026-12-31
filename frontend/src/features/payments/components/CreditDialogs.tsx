'use client';

import { FieldDate } from '@/components/FieldDate';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { FieldSelect } from '@/components/FieldSelect';
import { Button } from '@/components/ui/button';
import { ReasonField } from '@/features/fees/components/DiscountDialogs';
import { FeeFormDialog } from '@/features/fees/components/effect';
import { Note } from '@/features/fees/components/FeePlanView';
import { isPlainDate, todayInTunis } from '@/lib/dates';
import { compareAmounts, formatMoney, parseAmount, subtractAmounts, sumAmounts } from '@/lib/money';
import type { cancelRefund, recordRefund, spendCredit, undoCreditUse } from '../actions';
import { amountError, amountField, type FormErrors, sharingErrors, typedSharing } from '../form';
import { dayText } from '../format';
import {
  type AccountFamily,
  type AccountStudent,
  type FamilyAccount,
  type FamilyBalance,
  type PaymentCreditUse,
  type PaymentEffectRequest,
  type Refund,
  REFUND_METHODS,
  type RefundMethod,
} from '../types';
import { useKeyedAction } from '../use-keyed-action';
import { useMoneyAction } from '../use-money-action';
import { useFamilyText } from './bits';
import { MoneyEffectBox, useMoneyEffect } from './effect';
import { MoneyField, useErrorText } from './MoneyField';
import { SharingFields } from './SharingFields';

/** Dialogs of the credit of a family (F-105 AC-24 to AC-27, AC-39). Also for the family page. */
const help = 'text-sm text-muted-foreground';
const focusFirstError = () =>
  setTimeout(() => {
    document.querySelector<HTMLElement>('[role="dialog"] [aria-invalid="true"]')?.focus();
  });

const smaller = (a: string, b: string) => (compareAmounts(a, b) < 0 ? a : b);

/**
 * "Utiliser l'avoir" (AC-25): the amount can be changed, then each installment. No receipt: no new
 * money comes in. The key outlives the dialog (`use-keyed-action.ts`), so nothing is used twice.
 */
export function UseCreditDialog({
  tenantId,
  account,
  action,
  onClose,
  onDone,
}: {
  tenantId: string;
  account: FamilyAccount;
  action: typeof spendCredit;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('payments');
  const locale = useLocale();
  const errorText = useErrorText();
  const familyText = useFamilyText();
  const { balance, installments, establishment, family } = account;
  const [proposed] = useState(() => amountField(smaller(balance.credit, balance.left)));
  const [typed, setTyped] = useState(proposed);
  /** Lines changed by hand; `null` = the proposal. */
  const [byHand, setByHand] = useState<Record<string, string> | null>(null);
  const [asked, setAsked] = useState(false);
  const { pending, failure, failures, lost, submit, close } = useKeyedAction<
    Omit<Parameters<typeof action>[0], 'idempotencyKey'>
  >(
    { action: 'use-credit', establishmentId: establishment.id, familyId: family.id },
    JSON.stringify([typed, byHand]),
    action,
    { onClose, onDone },
  );

  const lines = byHand && typedSharing(byHand, installments);
  const amount = lines ? sumAmounts(lines.map((l) => l.amount)) : parseAmount(typed);
  const errors: FormErrors = byHand ? sharingErrors(byHand, installments, balance.credit) : {};
  if (errors.sharing) errors.sharing = 'max';
  const wrong =
    !byHand &&
    (amountError(typed) ?? (amount && compareAmounts(amount, balance.credit) > 0 ? 'max' : null));
  const valid = !wrong && Object.keys(errors).length === 0 && (!lines || lines.length > 0);
  const request: PaymentEffectRequest | null = !valid
    ? null
    : {
        action: 'USE_CREDIT',
        familyId: family.id,
        ...(lines
          ? { sharing: lines.map(({ installmentId, amount: a }) => ({ installmentId, amount: a })) }
          : { amount: smaller(amount!, balance.left) }),
      };
  // What is left of each installment travels with the request: any change asks again.
  const effect = useMoneyEffect(
    establishment.id,
    request,
    [failures, balance.credit, ...installments.map((i) => `${i.id}=${i.left}`)].join('/'),
  );

  function confirm() {
    if (lost) return submit(lost);
    setAsked(true);
    if (!valid) return void focusFirstError();
    const sharing =
      lines ??
      effect.effect!.pays.map((p) => ({
        installmentId: p.installment.id,
        amount: p.amount,
        left: p.installment.left,
      }));
    submit({ tenantId, establishmentId: establishment.id, familyId: family.id, sharing });
  }

  return (
    <FeeFormDialog
      testId="use-credit"
      title={t('dialog.useTitle')}
      description={
        <>
          {familyText(family)} ·{' '}
          <strong>
            {t('dialog.useAvailable', { amount: formatMoney(balance.credit, locale) })}
          </strong>
        </>
      }
      confirmLabel={effect.effect?.blockedBy && !lost ? null : t('dialog.useConfirm')}
      dismissLabel={t('close')}
      pending={pending}
      // A wrong amount is said on click.
      blocked={valid && !effect.ok && !lost}
      dirty={byHand !== null || typed !== proposed}
      failure={failure}
      noAnswer={`${t('dialog.noAnswer')} ${t('dialog.noAnswerKey')}`}
      onClose={close}
      onSubmit={confirm}
    >
      {byHand ? (
        <SharingFields
          installments={installments}
          students={family.students}
          typed={byHand}
          errors={errors}
          onChange={(id, value) => setByHand({ ...byHand, [id]: value })}
        />
      ) : (
        <MoneyField
          id="credit-amount"
          label={t('dialog.useAmount')}
          inputMode="decimal"
          aria-required
          value={typed}
          onValueChange={setTyped}
          error={asked && wrong ? errorText(wrong) : undefined}
        />
      )}
      <Button
        type="button"
        variant="link"
        className="self-start"
        disabled={!byHand && !effect.effect}
        onClick={() =>
          setByHand(
            byHand
              ? null
              : Object.fromEntries(
                  effect.effect!.pays.map((p) => [p.installment.id, amountField(p.amount)]),
                ),
          )
        }
        data-testid="credit-by-hand"
      >
        {byHand ? t('sharing.reset') : t('sharing.editNamed')}
      </Button>
      <MoneyEffectBox
        state={effect}
        students={family.students}
        linesTitle={t('effect.creditPays')}
        linesOf="pays"
      />
      <p className={help}>{t('dialog.useHelp')}</p>
    </FeeFormDialog>
  );
}

/** "Annuler cette utilisation" (AC-26). */
export function UndoCreditDialog({
  tenantId,
  establishmentId,
  use,
  version,
  students,
  action,
  onClose,
  onDone,
}: {
  tenantId: string;
  establishmentId: string;
  use: PaymentCreditUse;
  /** Of the payment. */
  version: number;
  students: readonly AccountStudent[];
  action: typeof undoCreditUse;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('payments');
  const { pending, failure, failures, run } = useMoneyAction();
  const effect = useMoneyEffect(
    establishmentId,
    { action: 'UNDO_CREDIT_USE', creditUseId: use.id },
    `${failures}/${version}`,
  );
  return (
    <FeeFormDialog
      testId="undo-credit"
      title={t('dialog.undoTitle')}
      confirmLabel={effect.effect?.blockedBy ? null : t('dialog.undoConfirm')}
      dismissLabel={t('close')}
      destructive
      pending={pending}
      blocked={!effect.ok}
      dirty={false}
      failure={failure}
      noAnswer={t('dialog.noAnswer')}
      onClose={onClose}
      onSubmit={() =>
        run(() => action({ tenantId, establishmentId, creditUseId: use.id }), {
          onSuccess: onDone,
        })
      }
    >
      <MoneyEffectBox state={effect} students={students} />
    </FeeFormDialog>
  );
}

/** "Rembourser l'avoir" (AC-27): only money already cashed. */
export function RefundDialog({
  tenantId,
  establishmentId,
  family,
  balance,
  action,
  onClose,
  onDone,
}: {
  tenantId: string;
  establishmentId: string;
  family: AccountFamily;
  balance: FamilyBalance;
  action: typeof recordRefund;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('payments');
  const locale = useLocale();
  const errorText = useErrorText();
  const familyText = useFamilyText();
  const today = todayInTunis();
  const [start] = useState({
    amount: amountField(balance.refundableCredit),
    method: 'CASH' as RefundMethod,
    date: today,
    reason: '',
  });
  const [form, setForm] = useState(start);
  const [asked, setAsked] = useState(false);
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const { pending, failure, failures, lost, submit, close } = useKeyedAction<
    Omit<Parameters<typeof action>[0], 'idempotencyKey'>
  >({ action: 'refund', establishmentId, familyId: family.id }, JSON.stringify(form), action, {
    onClose,
    onDone,
  });
  const amount = parseAmount(form.amount);
  const wrong =
    amountError(form.amount) ??
    (amount && compareAmounts(amount, balance.refundableCredit) > 0 ? 'max' : null);
  const dateError = !isPlainDate(form.date) ? 'date' : form.date > today ? 'future' : null;
  const effect = useMoneyEffect(
    establishmentId,
    wrong ? null : { action: 'REFUND', familyId: family.id, amount: amount! },
    `${failures}/${balance.refundableCredit}`,
  );
  const paper = subtractAmounts(balance.credit, balance.refundableCredit);
  const refused = failure?.fieldErrors;

  function confirm() {
    if (lost) return submit(lost);
    setAsked(true);
    if (wrong || dateError || !form.reason.trim()) return void focusFirstError();
    submit({
      tenantId,
      establishmentId,
      familyId: family.id,
      amount: amount!,
      method: form.method,
      refundDate: form.date,
      reason: form.reason,
    });
  }

  return (
    <FeeFormDialog
      testId="refund-credit"
      title={t('dialog.refundTitle')}
      description={
        <>
          {familyText(family)} ·{' '}
          <strong>
            {t('dialog.refundable', { amount: formatMoney(balance.refundableCredit, locale) })}
          </strong>
        </>
      }
      confirmLabel={effect.effect?.blockedBy && !lost ? null : t('dialog.refundConfirm')}
      dismissLabel={t('close')}
      destructive
      pending={pending}
      blocked={!wrong && !effect.ok && !lost}
      dirty={(Object.keys(start) as Array<keyof typeof start>).some((k) => form[k] !== start[k])}
      failure={failure}
      knownFields={['amount', 'refundDate', 'reason']}
      noAnswer={`${t('dialog.noAnswer')} ${t('dialog.noAnswerKey')}`}
      onClose={close}
      onSubmit={confirm}
    >
      {compareAmounts(paper, '0.000') > 0 && (
        <Note testId="refund-paper">
          {t('dialog.refundPaper', { amount: formatMoney(paper, locale) })}
        </Note>
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        <MoneyField
          id="refund-amount"
          label={t('dialog.refundAmount')}
          inputMode="decimal"
          aria-required
          value={form.amount}
          onValueChange={(value) => set({ amount: value })}
          error={
            asked && wrong ? errorText(wrong) : refused?.amount ? errorText('invalid') : undefined
          }
        />
        <FieldSelect
          id="refund-method"
          label={t('dialog.refundMethod')}
          value={form.method}
          options={REFUND_METHODS.map((m) => ({ value: m, label: t(`method.${m}`) }))}
          onValueChange={(m) => set({ method: m as RefundMethod })}
          data-testid="refund-method"
        />
        <FieldDate
          id="refund-date"
          data-testid="refund-date"
          label={t('dialog.date')}
          max={today}
          aria-required
          value={form.date}
          onValueChange={(date) => set({ date })}
          errorMessage={
            asked && dateError
              ? errorText(dateError)
              : refused?.refundDate
                ? errorText('invalid')
                : undefined
          }
        />
      </div>
      <ReasonField
        id="refund-reason"
        value={form.reason}
        onChange={(reason) => set({ reason })}
        missing={asked && !form.reason.trim()}
        error={refused?.reason}
      />
      <MoneyEffectBox state={effect} students={family.students} />
      <p className={help}>{t('dialog.refundHelp')}</p>
    </FeeFormDialog>
  );
}

/** "Annuler ce remboursement ?": the amount becomes credit again. */
export function CancelRefundDialog({
  tenantId,
  establishmentId,
  refund,
  students,
  action,
  onClose,
  onDone,
}: {
  tenantId: string;
  establishmentId: string;
  refund: Pick<Refund, 'id' | 'version' | 'amount' | 'refundDate'>;
  students: readonly AccountStudent[];
  action: typeof cancelRefund;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('payments');
  const locale = useLocale();
  const { pending, failure, failures, run } = useMoneyAction();
  const [reason, setReason] = useState('');
  const [asked, setAsked] = useState(false);
  const effect = useMoneyEffect(
    establishmentId,
    { action: 'CANCEL_REFUND', refundId: refund.id },
    `${failures}/${refund.version}`,
  );
  return (
    <FeeFormDialog
      testId="cancel-refund"
      title={t('dialog.cancelRefundTitle')}
      description={`${formatMoney(refund.amount, locale)} · ${dayText(refund.refundDate)}`}
      confirmLabel={effect.effect?.blockedBy ? null : t('detail.cancelRefund')}
      dismissLabel={t('close')}
      destructive
      pending={pending}
      blocked={!effect.ok}
      dirty={reason !== ''}
      failure={failure}
      knownFields={['reason']}
      noAnswer={t('dialog.noAnswer')}
      onClose={onClose}
      onSubmit={() => {
        setAsked(true);
        if (!reason.trim()) return void focusFirstError();
        run(
          () =>
            action({
              tenantId,
              establishmentId,
              refundId: refund.id,
              version: refund.version,
              reason,
            }),
          { onSuccess: onDone },
        );
      }}
    >
      <ReasonField
        id="cancel-refund-reason"
        value={reason}
        onChange={setReason}
        missing={asked && !reason.trim()}
        error={failure?.fieldErrors?.reason}
      />
      <MoneyEffectBox state={effect} students={students} />
    </FeeFormDialog>
  );
}
