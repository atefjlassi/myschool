'use client';

import { FieldDate } from '@/components/FieldDate';
import { PlusIcon, XIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { FieldAction } from '@/components/FieldAction';
import { Button } from '@/components/ui/button';
import { isZero } from '@/lib/money';
import { BANKS, countedRows, type FormErrors, isPaper, MAX_MEANS, type MeansRow } from '../form';
import { amountText, coverText, groupLines, installmentLine, severalYears } from '../format';
import type { AccountStudent, PaymentMethod, SharingProposal } from '../types';
import { BankField } from './BankField';
import { useFirstNames } from './bits';
import { MoneyField, useErrorText } from './MoneyField';

const ADDABLE: PaymentMethod[] = ['CHEQUE', 'BILL_OF_EXCHANGE', 'TRANSFER'];

/** "Ce que la famille donne" (AC-3 to AC-5): one row per means, and under it what it pays (AC-9). */
export function MeansFields({
  rows,
  errors,
  proposal,
  loading,
  students,
  dueToday,
  onChange,
  onAdd,
  onRemove,
  onDueToday,
}: {
  rows: readonly MeansRow[];
  errors: FormErrors;
  proposal: SharingProposal | null;
  loading: boolean;
  students: readonly AccountStudent[];
  dueToday: string;
  onChange: (key: number, patch: Partial<MeansRow>) => void;
  onAdd: (method: PaymentMethod) => void;
  onRemove: (key: number) => void;
  onDueToday: (key: number) => void;
}) {
  const t = useTranslations('payments');
  const locale = useLocale();
  const nameOf = useFirstNames(students);
  const errorText = useErrorText();
  const counted = countedRows(rows);

  /** "Couvre : octobre (Meriem 212,000…)", from the split of the server. */
  function cover(row: MeansRow): string {
    // One amount in cash: the sharing beside it says the same.
    if (rows.length < 2 && !isPaper(row.method)) return '';
    // An older answer with other means says nothing about this one.
    const mine =
      proposal?.means.length === counted.length ? proposal.means[counted.indexOf(row)] : null;
    if (!proposal || !mine) return '';
    const byId = new Map(proposal.lines.map((l) => [l.installment.id, l.installment]));
    const lines = mine.lines.flatMap((l) => {
      const installment = byId.get(l.installmentId);
      return installment ? [installmentLine(installment, l.amount)] : [];
    });
    const list = coverText(groupLines(lines, locale), nameOf, locale, severalYears(lines));
    return [
      list && (isPaper(row.method) ? t('form.covers', { list }) : t('form.pays', { list })),
      !isZero(mine.credit) && t('form.inCredit', { amount: amountText(mine.credit) }),
    ]
      .filter(Boolean)
      .join(' · ');
  }

  const last = rows.at(-1)!.method;
  const order = [
    ...ADDABLE.filter((m) => m === last),
    ...ADDABLE.filter((m) => m !== last),
    ...(rows.some((r) => r.method === 'CASH') ? [] : (['CASH'] as const)),
  ];

  return (
    <>
      <div className="flex flex-col gap-4">
        {rows.map((row) => {
          const same = rows.filter((r) => r.method === row.method);
          const method = t(`method.${row.method}`);
          const name =
            same.length > 1
              ? t('form.numbered', { name: method, n: same.indexOf(row) + 1 })
              : method;
          const field = (f: string) => {
            const code = errors[`m${row.key}.${f}`];
            return { id: `m${row.key}-${f}`, error: code && errorText(code) };
          };
          const covered = cover(row);
          const coverLine = covered && (
            <p
              className="text-sm text-muted-foreground"
              aria-busy={loading}
              data-testid="means-cover"
            >
              {covered}
            </p>
          );
          const remove = (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t('form.actionNamed', { action: t('form.remove'), name })}
              onClick={() => onRemove(row.key)}
              data-testid="means-remove"
            >
              <XIcon />
            </Button>
          );
          const amount = {
            ...field('amount'),
            value: row.amount,
            onValueChange: (value: string) => onChange(row.key, { amount: value }),
            inputMode: 'decimal' as const,
            'aria-required': true,
            'data-amount': true,
          };
          if (row.method === 'CASH') {
            return (
              <div key={row.key} className="flex flex-col gap-2" data-testid="means-cash">
                <div className="flex flex-wrap items-end gap-2 sm:items-start">
                  <MoneyField
                    {...amount}
                    label={t('form.cashLabel')}
                    placeholder="0,000"
                    className="flex-1 basis-44"
                    data-first
                  />
                  {!isZero(dueToday) && !row.amount && (
                    <FieldAction>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => onDueToday(row.key)}
                        data-testid="due-today"
                      >
                        {t('form.dueToday', { amount: amountText(dueToday) })}
                      </Button>
                    </FieldAction>
                  )}
                  {rows.length > 1 && <FieldAction>{remove}</FieldAction>}
                </div>
                {coverLine}
              </div>
            );
          }
          const bill = row.method === 'BILL_OF_EXCHANGE';
          const transfer = row.method === 'TRANSFER';
          return (
            <div
              key={row.key}
              role="group"
              aria-label={name}
              data-testid="means-row"
              className="flex flex-col gap-3 not-first:border-t not-first:pt-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-x-2">
                <h3 className="text-sm font-medium">{name}</h3>
                <span className="flex items-center gap-1">
                  {!transfer && !row.more && (
                    <Button
                      type="button"
                      variant="link"
                      aria-label={t('form.actionNamed', {
                        action: bill ? t('form.billDetails') : t('form.otherHolderNamed'),
                        name,
                      })}
                      onClick={() => {
                        onChange(row.key, { more: true });
                        setTimeout(() => document.getElementById(`m${row.key}-holder`)?.focus());
                      }}
                      data-testid="means-more"
                    >
                      {bill ? t('form.billDetails') : t('form.otherHolder')}
                    </Button>
                  )}
                  {remove}
                </span>
              </div>
              <div className="grid grid-cols-2 items-start gap-3 md:grid-cols-[1fr_1.15fr_1fr_1.25fr]">
                <MoneyField {...amount} label={t('form.amount')} />
                {!transfer && (!bill || row.more) && (
                  <BankField
                    {...field('bank')}
                    label={bill ? t('form.bankOptional') : t('form.bank')}
                    value={row.bank}
                    onValueChange={(bank) => onChange(row.key, { bank })}
                    banks={BANKS}
                    maxLength={100}
                    aria-required={!bill || undefined}
                  />
                )}
                {(!bill || row.more) && (
                  <MoneyField
                    {...field('number')}
                    label={
                      transfer
                        ? t('form.reference')
                        : bill
                          ? t('form.numberOptional')
                          : t('form.number')
                    }
                    value={row.number}
                    onValueChange={(number) => onChange(row.key, { number })}
                    inputMode={transfer ? undefined : 'numeric'}
                    maxLength={50}
                    aria-required={!bill || undefined}
                  />
                )}
                <FieldDate
                  id={`m${row.key}-date`}
                  errorMessage={field('date').error}
                  data-testid={`m${row.key}-date`}
                  label={bill ? t('form.dueDate') : t('form.date')}
                  value={row.date}
                  onValueChange={(date) => onChange(row.key, { date })}
                  aria-required
                />
              </div>
              {row.more && (
                <MoneyField
                  {...field('holder')}
                  label={bill ? t('form.signer') : t('form.holder')}
                  value={row.holder}
                  onValueChange={(holder) => onChange(row.key, { holder })}
                  dir="auto"
                  maxLength={200}
                />
              )}
              {coverLine}
            </div>
          );
        })}
      </div>
      {rows.length < MAX_MEANS && (
        <div className="flex flex-wrap gap-2">
          {order.map((method) => (
            <Button
              key={method}
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onAdd(method)}
              data-testid={`add-${method}`}
            >
              <PlusIcon data-icon="inline-start" aria-hidden />
              {method === last && method !== 'CASH'
                ? t(`form.another.${method}`)
                : t(`method.${method}`)}
            </Button>
          ))}
        </div>
      )}
    </>
  );
}
