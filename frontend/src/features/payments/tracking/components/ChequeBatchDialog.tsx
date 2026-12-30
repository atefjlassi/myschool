'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { FieldDate } from '@/components/FieldDate';
import { Notice } from '@/components/Notice';
import { Amount } from '@/features/fees/components/bits';
import { FeeFormDialog } from '@/features/fees/components/effect';
import { isPlainDate } from '@/lib/dates';
import { sumAmounts } from '@/lib/money';
import type { clearCheques, depositCheques, undoDeposits } from '../../actions';
import { useFamilyText, useMeansText } from '../../components/bits';
import { useErrorText } from '../../components/MoneyField';
import { dayText, listJoin } from '../../format';
import type { ChequeItem } from '../../types';
import { useMoneyAction } from '../../use-money-action';

export type BatchKind = 'deposit' | 'undo' | 'clear';
type Cheque = Pick<
  ChequeItem,
  | 'id'
  | 'paymentVersion'
  | 'paymentDate'
  | 'depositedOn'
  | 'method'
  | 'bank'
  | 'number'
  | 'date'
  | 'amount'
> & { family?: ChequeItem['family'] };

/**
 * One action on the ticked cheques, all or none (F-106 AC-21 to AC-25): the cheques, their sum for the
 * bank, and a date. A cheque with a later date is said before confirming, never refused (AC-22).
 */
export function ChequeBatchDialog({
  tenantId,
  establishmentId,
  kind,
  cheques,
  today,
  actions,
  onStale,
  onClose,
  onDone,
}: {
  tenantId: string;
  establishmentId: string;
  kind: BatchKind;
  cheques: readonly Cheque[];
  today: string;
  actions: {
    deposit: typeof depositCheques;
    undoDeposit: typeof undoDeposits;
    clear?: typeof clearCheques;
  };
  /** Somebody changed one of them. */
  onStale?: () => void;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('tracking');
  const locale = useLocale();
  const meansText = useMeansText();
  const familyText = useFamilyText();
  const { pending, failure, run } = useMoneyAction();
  // The list behind is read again after a conflict: the window keeps what was ticked.
  const [sent] = useState(cheques);
  const [date, setDate] = useState(today);
  const [asked, setAsked] = useState(false);
  /** Not before the last of the payments, nor of the deposits. */
  const earliest = sent
    .map((c) =>
      kind === 'clear' && c.depositedOn && c.depositedOn > c.paymentDate
        ? c.depositedOn
        : c.paymentDate,
    )
    .reduce((a, b) => (a > b ? a : b), '');
  const errorText = useErrorText(earliest);
  const code =
    kind === 'undo'
      ? null
      : !isPlainDate(date)
        ? 'date'
        : date > today
          ? 'future'
          : date < earliest
            ? 'early'
            : null;
  const early =
    kind === 'deposit' && isPlainDate(date)
      ? sent.filter((c) => c.method === 'CHEQUE' && c.date && c.date > date).length
      : 0;
  // `cheques[2]`: the ones that changed since the list was read.
  const changed = Object.keys(failure?.fieldErrors ?? {}).flatMap((path) => {
    const m = /^cheques\[(\d+)\]$/.exec(path);
    const found = m && sent[Number(m[1])];
    return found ? [meansText(found)] : [];
  });
  const title = {
    deposit: t('cheques.deposit'),
    undo: t('cheques.undoDeposit'),
    clear: t('cheques.clear'),
  };

  function submit() {
    setAsked(true);
    if (code) return document.getElementById('batch-date')?.focus();
    const input = {
      tenantId,
      establishmentId,
      cheques: sent.map((c) => ({ id: c.id, version: c.paymentVersion })),
    };
    run(
      () =>
        kind === 'undo'
          ? actions.undoDeposit(input)
          : kind === 'clear' && actions.clear
            ? actions.clear({ ...input, date })
            : actions.deposit({ ...input, date }),
      { onSuccess: onDone, onFailure: () => onStale?.() },
    );
  }

  return (
    <FeeFormDialog
      testId="cheque-batch"
      title={title[kind]}
      confirmLabel={changed.length > 0 ? null : t('cheques.confirm')}
      dismissLabel={t('window.close')}
      pending={pending}
      dirty={date !== today}
      failure={changed.length > 0 ? null : failure}
      knownFields={['date']}
      onClose={onClose}
      onSubmit={submit}
    >
      {changed.length > 0 && (
        <Notice tone="destructive" role="alert" testId="batch-changed">
          {t('cheques.changed', { list: listJoin(changed, locale) })}
        </Notice>
      )}
      <ul className="max-h-60 divide-y overflow-y-auto" data-testid="batch-list">
        {sent.map((c) => (
          <li key={c.id} className="flex flex-wrap justify-between gap-x-3 py-1.5">
            <span className="min-w-0">
              {meansText(c)}
              {c.family && <> · {familyText(c.family)}</>}
            </span>
            <Amount value={c.amount} />
          </li>
        ))}
      </ul>
      <p className="flex justify-between gap-3 border-t pt-2 font-semibold">
        <span>{t('cheques.sum')}</span>
        <span data-testid="batch-sum">
          <Amount value={sumAmounts(sent.map((c) => c.amount))} />
        </span>
      </p>
      {kind !== 'undo' && (
        <FieldDate
          id="batch-date"
          data-testid="batch-date"
          label={t('cheques.day')}
          min={earliest}
          max={today}
          value={date}
          onValueChange={setDate}
          aria-required
          errorMessage={
            asked && code
              ? code === 'early'
                ? t('cheques.beforePayment', { date: dayText(earliest) })
                : errorText(code)
              : failure?.fieldErrors?.date
                ? errorText('invalid')
                : undefined
          }
        />
      )}
      {early > 0 && (
        <Notice tone="warning" role="note" testId="batch-early">
          {t('cheques.early', { n: early })}
        </Notice>
      )}
      <p className="text-sm text-muted-foreground">{t(`cheques.${kind}Help`)}</p>
    </FeeFormDialog>
  );
}
