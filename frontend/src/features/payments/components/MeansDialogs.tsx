'use client';

import { FieldDate } from '@/components/FieldDate';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { FieldSelect } from '@/components/FieldSelect';
import { Button } from '@/components/ui/button';
import { ReasonField } from '@/features/fees/components/DiscountDialogs';
import { FeeFormDialog } from '@/features/fees/components/effect';
import { Note } from '@/features/fees/components/FeePlanView';
import { isPlainDate, todayInTunis } from '@/lib/dates';
import { compareAmounts, formatMoney, subtractAmounts, sumAmounts } from '@/lib/money';
import type { cancelPayment, clearMeans, putBackMeans, rejectMeans, returnMeans } from '../actions';
import { dayText, receiptNumber } from '../format';
import {
  type Payment,
  type PaymentEffectRequest,
  type PaymentMeans,
  type Refund,
  REJECTION_REASONS,
  type RejectionReason,
} from '../types';
import { useMoneyAction } from '../use-money-action';
import { DangerNote, useFamilyText, useMeansText } from './bits';
import { MoneyEffectBox, useMoneyEffect } from './effect';
import { useErrorText } from './MoneyField';

/**
 * Dialogs of a payment and its cheques (F-105 AC-18 to AC-23, AC-37 to AC-39). Each one shows what
 * it does to the family before confirming; "Fermer" is the way out, because "Annuler" here means
 * cancelling money (README, choice 12).
 */
export type MeansDialogProps = {
  tenantId: string;
  payment: Pick<Payment, 'id' | 'version' | 'paymentDate' | 'establishment' | 'family'>;
  means: Pick<
    PaymentMeans,
    'id' | 'method' | 'bank' | 'number' | 'date' | 'amount' | 'status' | 'depositedOn'
  >;
  onClose: () => void;
  onDone: () => void;
};

const help = 'text-sm text-muted-foreground';

/** Today by default, between the payment date and today. */
function useStatusDate(
  payment: MeansDialogProps['payment'],
  depositedOn: string | null | undefined,
) {
  const today = todayInTunis();
  const tAll = useTranslations();
  /** F-106 AC-24: nor before it went to the bank. */
  const deposited = !!depositedOn && depositedOn > payment.paymentDate;
  const earliest = deposited ? depositedOn : payment.paymentDate;
  const errorText = useErrorText(payment.paymentDate);
  const [date, setDate] = useState(today);
  const [asked, setAsked] = useState(false);
  const code = !isPlainDate(date)
    ? 'date'
    : date > today
      ? 'future'
      : date < earliest
        ? 'beforePayment'
        : null;
  return {
    date,
    ok: code === null,
    dirty: date !== today,
    ask: () => setAsked(true),
    field: (label: string, refused?: string) => (
      <FieldDate
        id="means-date"
        data-testid="means-date"
        label={label}
        min={earliest}
        max={today}
        value={date}
        onValueChange={setDate}
        aria-required
        errorMessage={
          asked && code === 'beforePayment' && deposited
            ? tAll('tracking.cheques.beforePayment', { date: dayText(earliest) })
            : asked && code
              ? errorText(code)
              : refused
                ? errorText('invalid')
                : undefined
        }
      />
    ),
  };
}

const focusOn = (id: string) => document.getElementById(id)?.focus();

const target = (
  tenantId: string,
  payment: MeansDialogProps['payment'],
  means: MeansDialogProps['means'],
) => ({
  tenantId,
  establishmentId: payment.establishment.id,
  paymentId: payment.id,
  paymentMeansId: means.id,
  version: payment.version,
});

function useMeansEffect(
  payment: MeansDialogProps['payment'],
  means: MeansDialogProps['means'],
  action: PaymentEffectRequest['action'],
) {
  return useMoneyEffect(
    payment.establishment.id,
    { action, paymentMeansId: means.id },
    payment.version,
  );
}

/** "Chèque BIAT n° 1204582 du 05/11/2026 · 700,000 DT". */
function MeansLine({ means }: { means: MeansDialogProps['means'] }) {
  const locale = useLocale();
  const text = useMeansText();
  return (
    <>
      {text(means)} · <strong>{formatMoney(means.amount, locale)}</strong>
    </>
  );
}

export function ClearDialog({
  tenantId,
  payment,
  means,
  action,
  onClose,
  onDone,
}: MeansDialogProps & { action: typeof clearMeans }) {
  const t = useTranslations('payments');
  const { pending, failure, run } = useMoneyAction();
  const day = useStatusDate(payment, means.depositedOn);
  const effect = useMeansEffect(payment, means, 'CLEAR_MEANS');
  return (
    <FeeFormDialog
      testId="clear-means"
      title={t('dialog.clearTitle')}
      description={<MeansLine means={means} />}
      confirmLabel={effect.effect?.blockedBy ? null : t('dialog.clearConfirm')}
      dismissLabel={t('close')}
      pending={pending}
      blocked={!effect.ok}
      dirty={day.dirty}
      failure={failure}
      noAnswer={t('dialog.noAnswer')}
      knownFields={['date']}
      onClose={onClose}
      onSubmit={() => {
        day.ask();
        if (!day.ok) return focusOn('means-date');
        run(() => action({ ...target(tenantId, payment, means), date: day.date }), {
          onSuccess: onDone,
        });
      }}
    >
      {day.field(t('dialog.clearDate'), failure?.fieldErrors?.date)}
      <MoneyEffectBox state={effect} students={payment.family.students} />
    </FeeFormDialog>
  );
}

export function RejectDialog({
  tenantId,
  payment,
  means,
  action,
  onClose,
  onDone,
}: MeansDialogProps & { action: typeof rejectMeans }) {
  const t = useTranslations('payments');
  const errorText = useErrorText();
  const { pending, failure, run } = useMoneyAction();
  const day = useStatusDate(payment, means.depositedOn);
  const [reason, setReason] = useState<RejectionReason | ''>('');
  const [asked, setAsked] = useState(false);
  const effect = useMeansEffect(payment, means, 'REJECT_MEANS');
  return (
    <FeeFormDialog
      testId="reject-means"
      title={t('dialog.rejectTitle')}
      description={<MeansLine means={means} />}
      confirmLabel={effect.effect?.blockedBy ? null : t('dialog.rejectConfirm')}
      dismissLabel={t('close')}
      destructive
      pending={pending}
      blocked={!effect.ok}
      dirty={day.dirty || reason !== ''}
      failure={failure}
      noAnswer={t('dialog.noAnswer')}
      knownFields={['date', 'reason']}
      onClose={onClose}
      onSubmit={() => {
        day.ask();
        setAsked(true);
        if (!day.ok) return focusOn('means-date');
        if (!reason) return focusOn('reject-reason');
        run(() => action({ ...target(tenantId, payment, means), date: day.date, reason }), {
          onSuccess: onDone,
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {day.field(t('dialog.rejectDate'), failure?.fieldErrors?.date)}
        <FieldSelect
          id="reject-reason"
          label={t('dialog.rejectReason')}
          value={reason}
          placeholder={t('dialog.choose')}
          options={REJECTION_REASONS.map((r) => ({ value: r, label: t(`reason.${r}`) }))}
          onValueChange={(r) => setReason(r as RejectionReason | '')}
          aria-required
          error={(asked && !reason) || failure?.fieldErrors?.reason ? 'pick' : undefined}
          errorMessage={errorText('pick')}
          data-testid="reject-reason"
        />
      </div>
      <MoneyEffectBox state={effect} students={payment.family.students} />
      <p className={help}>{t('dialog.rejectHelp')}</p>
    </FeeFormDialog>
  );
}

export function ReturnDialog({
  tenantId,
  payment,
  means,
  action,
  onClose,
  onDone,
}: MeansDialogProps & { action: typeof returnMeans }) {
  const t = useTranslations('payments');
  const { pending, failure, run } = useMoneyAction();
  const day = useStatusDate(payment, means.depositedOn);
  const [reason, setReason] = useState('');
  const [asked, setAsked] = useState(false);
  const effect = useMeansEffect(payment, means, 'RETURN_MEANS');
  return (
    <FeeFormDialog
      testId="return-means"
      title={t('detail.return')}
      description={<MeansLine means={means} />}
      confirmLabel={effect.effect?.blockedBy ? null : t('detail.return')}
      dismissLabel={t('close')}
      destructive
      pending={pending}
      blocked={!effect.ok}
      dirty={day.dirty || reason !== ''}
      failure={failure}
      noAnswer={t('dialog.noAnswer')}
      knownFields={['date', 'reason']}
      onClose={onClose}
      onSubmit={() => {
        day.ask();
        setAsked(true);
        if (!day.ok) return focusOn('means-date');
        if (!reason.trim()) return focusOn('return-reason');
        run(() => action({ ...target(tenantId, payment, means), date: day.date, reason }), {
          onSuccess: onDone,
        });
      }}
    >
      {day.field(t('dialog.date'), failure?.fieldErrors?.date)}
      <ReasonField
        id="return-reason"
        value={reason}
        onChange={setReason}
        missing={asked && !reason.trim()}
        error={failure?.fieldErrors?.reason}
      />
      <MoneyEffectBox state={effect} students={payment.family.students} />
      <p className={help}>{t('dialog.returnHelp')}</p>
    </FeeFormDialog>
  );
}

/** "Remettre en « reçu »" (AC-22): a wrong status is corrected. */
export function PutBackDialog({
  tenantId,
  payment,
  means,
  action,
  onClose,
  onDone,
}: MeansDialogProps & { action: typeof putBackMeans }) {
  const t = useTranslations('payments');
  const locale = useLocale();
  const { pending, failure, run } = useMoneyAction();
  const effect = useMeansEffect(payment, means, 'PUT_BACK_MEANS');
  const e = effect.effect;
  const refunded = e?.blockedBy === 'cheque.refunded';
  const credit =
    e && means.status !== 'CLEARED'
      ? subtractAmounts(e.balanceAfter.credit, e.balanceBefore.credit)
      : '0.000';
  return (
    <FeeFormDialog
      testId="put-back-means"
      title={t('detail.putBack')}
      description={<MeansLine means={means} />}
      confirmLabel={e?.blockedBy ? null : t('detail.putBack')}
      dismissLabel={t('close')}
      pending={pending}
      blocked={!effect.ok}
      dirty={false}
      failure={failure}
      noAnswer={t('dialog.noAnswer')}
      onClose={onClose}
      onSubmit={() => run(() => action(target(tenantId, payment, means)), { onSuccess: onDone })}
    >
      {refunded ? (
        <DangerNote testId="put-back-refunded">{t('dialog.putBackRefunded')}</DangerNote>
      ) : (
        <>
          <p className="text-sm">{t('dialog.putBackHelp')}</p>
          <MoneyEffectBox state={effect} students={payment.family.students} />
          {compareAmounts(credit, '0.000') > 0 && (
            <Note testId="put-back-credit">
              {t('dialog.putBackCredit', { amount: formatMoney(credit, locale) })}
            </Note>
          )}
        </>
      )}
    </FeeFormDialog>
  );
}

/** "Annuler ce paiement ?" (AC-37 to AC-39): refused while a refund used its money. */
export function CancelPaymentDialog({
  tenantId,
  payment,
  action,
  onCancelRefund,
  onClose,
  onDone,
}: Omit<MeansDialogProps, 'means' | 'payment'> & {
  payment: Payment;
  action: typeof cancelPayment;
  /** The refund to cancel first. */
  onCancelRefund: (refund: Refund) => void;
}) {
  const t = useTranslations('payments');
  const locale = useLocale();
  const familyText = useFamilyText();
  const { pending, failure, run } = useMoneyAction();
  const [reason, setReason] = useState('');
  const [asked, setAsked] = useState(false);
  const effect = useMoneyEffect(
    payment.establishment.id,
    { action: 'CANCEL_PAYMENT', paymentId: payment.id },
    payment.version,
  );
  const blockedBy = effect.effect?.blockedBy;
  const refunds = effect.effect?.blockingRefunds ?? [];
  const first = refunds.find((r) => r.canCancel);
  let body: ReactNode;
  if (blockedBy === 'payment.refunded') {
    body = (
      <DangerNote testId="cancel-refunded">
        {t('dialog.cancelRefunded', {
          amount: formatMoney(sumAmounts(refunds.map((r) => r.amount)), locale),
        })}
      </DangerNote>
    );
  } else {
    body = (
      <>
        <p className="text-sm">{t('dialog.cancelHelp')}</p>
        {!blockedBy && (
          <ReasonField
            id="cancel-reason"
            value={reason}
            onChange={setReason}
            missing={asked && !reason.trim()}
            error={failure?.fieldErrors?.reason}
          />
        )}
        <MoneyEffectBox state={effect} students={payment.family.students} />
      </>
    );
  }
  return (
    <FeeFormDialog
      testId="cancel-payment"
      title={t('dialog.cancelTitle')}
      description={
        <>
          {familyText(payment.family)} · {receiptNumber(payment.receipt)} ·{' '}
          <strong>{formatMoney(payment.total, locale)}</strong>
        </>
      }
      confirmLabel={blockedBy ? null : t('detail.cancel')}
      dismissLabel={t('close')}
      destructive
      pending={pending}
      blocked={!effect.ok}
      dirty={reason !== ''}
      failure={failure}
      noAnswer={t('dialog.noAnswer')}
      knownFields={['reason']}
      extra={
        blockedBy === 'payment.refunded' &&
        first && (
          <Button
            type="button"
            variant="destructive"
            onClick={() => onCancelRefund(first)}
            data-testid="cancel-refund-first"
          >
            {t('detail.cancelRefund')}
          </Button>
        )
      }
      onClose={onClose}
      onSubmit={() => {
        setAsked(true);
        if (!reason.trim()) return focusOn('cancel-reason');
        run(
          () =>
            action({
              tenantId,
              establishmentId: payment.establishment.id,
              paymentId: payment.id,
              version: payment.version,
              reason,
            }),
          { onSuccess: onDone },
        );
      }}
    >
      {body}
    </FeeFormDialog>
  );
}
