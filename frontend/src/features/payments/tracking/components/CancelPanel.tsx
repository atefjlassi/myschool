'use client';

import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { ReasonField } from '@/features/fees/components/DiscountDialogs';
import { ActionErrorMessage } from '@/features/platform/ActionErrorMessage';
import type { cancelPayment } from '../../actions';
import { MoneyEffectBox, useMoneyEffect } from '../../components/effect';
import type { AccountStudent, GridPayment } from '../../types';
import { useMoneyAction } from '../../use-money-action';
import { Body, type WindowResult } from './MonthWindow';
import { PaymentLink } from './PaidPanel';

/**
 * A payment that also pays other months, other children, or has several means (AC-53): everything that
 * would be due again is shown first, and OWNER or DIRECTOR writes why.
 */
export function CancelPanel({
  tenantId,
  establishmentId,
  payment: p,
  students,
  action,
  onPending,
  onStale,
  onClose,
  onDone,
}: {
  tenantId: string;
  establishmentId: string;
  payment: GridPayment;
  students: readonly AccountStudent[];
  action: typeof cancelPayment;
  onPending: (pending: boolean) => void;
  /** Somebody changed this payment: read it again. */
  onStale: () => void;
  onClose: () => void;
  onDone: (result: WindowResult) => void;
}) {
  const t = useTranslations('tracking');
  const { pending, failure, run } = useMoneyAction();
  const [reason, setReason] = useState('');
  const [asked, setAsked] = useState(false);
  const effect = useMoneyEffect(
    establishmentId,
    { action: 'CANCEL_PAYMENT', paymentId: p.paymentId },
    p.paymentVersion,
  );
  const blocked = !!effect.effect?.blockedBy;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (pending || !effect.ok) return;
    setAsked(true);
    if (!reason.trim()) return document.getElementById('window-cancel-reason')?.focus();
    onPending(true);
    run(
      () =>
        action({
          tenantId,
          establishmentId,
          paymentId: p.paymentId,
          version: p.paymentVersion,
          reason,
        }),
      {
        onSuccess: () => {
          onPending(false);
          onDone({ text: t('toast.cancelled') });
        },
        onFailure: ({ code }) => {
          onPending(false);
          if (code === 'resource.conflict') onStale();
        },
      },
    );
  }

  return (
    <form noValidate onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
      <Body
        footer={
          <>
            <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
              {t('window.close')}
            </Button>
            {!blocked && (
              <Button
                type="submit"
                variant="destructive"
                disabled={pending || !effect.ok}
                data-testid="window-cancel-save"
              >
                {pending ? t('window.saving') : t('window.cancelConfirm')}
              </Button>
            )}
          </>
        }
      >
        {failure?.code && (
          <ActionErrorMessage
            code={failure.code}
            trigger={failure}
            testId="window-failure"
            inPage
          />
        )}
        <p>{t('window.cancelHelp')}</p>
        <MoneyEffectBox state={effect} students={students} />
        {!blocked && (
          <ReasonField
            id="window-cancel-reason"
            value={reason}
            onChange={setReason}
            missing={asked && !reason.trim()}
            error={failure?.fieldErrors?.reason}
          />
        )}
        <PaymentLink establishmentId={establishmentId} payment={p} />
      </Body>
    </form>
  );
}
