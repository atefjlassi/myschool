'use client';

import { CheckIcon, PlusIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { FieldDate } from '@/components/FieldDate';
import { Notice } from '@/components/Notice';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Amount } from '@/features/fees/components/bits';
import { monthName, shortMonthName } from '@/features/fees/plan';
import { ActionErrorMessage } from '@/features/platform/ActionErrorMessage';
import { Link } from '@/i18n/navigation';
import { compareAmounts, formatMoney, isZero, parseAmount, sumAmounts } from '@/lib/money';
import type { recordPayment } from '../../actions';
import { useFirstNames, useMeansText } from '../../components/bits';
import { BankField } from '../../components/BankField';
import { DuplicateDialog } from '../../components/DuplicateDialog';
import { MoneyField, useErrorText } from '../../components/MoneyField';
import {
  amountField,
  BANKS,
  emptyRow,
  type FormErrors,
  isPaper,
  type MeansRow,
  meansInput,
  placeErrors,
  validate,
} from '../../form';
import { dayText, receiptNumber } from '../../format';
import { newPaymentHref } from '../../links';
import {
  type GridMonthAnswer,
  METHODS,
  type PaymentMethod,
  type PossibleDuplicate,
} from '../../types';
import { useMoneyAction } from '../../use-money-action';
import { BEFORE, boxAmount, payableMonths, shareOut } from '../grid';
import { Body, feeName, LineItem, PaidBefore, type WindowResult } from './MonthWindow';

/** Months offered before "Voir les autres mois". */
const FIRST = 8;

/** One payment and one receipt for this month and the others that are ticked (AC-49, AC-50). */
export function PayPanel({
  tenantId,
  establishmentId,
  yearLabel,
  data,
  month,
  paymentDate,
  today,
  readOnly,
  action,
  onSee,
  onUseCredit,
  onStale,
  onPending,
  onClose,
  onDone,
}: {
  tenantId: string;
  establishmentId: string;
  yearLabel: string;
  data: GridMonthAnswer;
  month: string;
  paymentDate: string;
  today: string;
  readOnly: boolean;
  action: typeof recordPayment;
  /** Opens a means already on this month. */
  onSee: (meansId: string) => void;
  onUseCredit: () => void;
  /** Somebody changed these months: read them again. */
  onStale: () => void;
  onPending: (pending: boolean) => void;
  onClose: () => void;
  onDone: (result: WindowResult) => void;
}) {
  const t = useTranslations('tracking');
  const tp = useTranslations('payments');
  const locale = useLocale();
  const { box, account } = data;
  const { family, balance, guardians, installments } = account;
  const nameOf = useFirstNames(family.students);
  const meansText = useMeansText();
  const errorText = useErrorText(account.earliestPaymentDate);
  const { pending, failure, run, setFailure } = useMoneyAction();

  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [also, setAlso] = useState<readonly string[]>([]);
  const [all, setAll] = useState(false);
  const [row, setRow] = useState<MeansRow>(() => emptyRow(0, 'CASH'));
  /** `null`: follows the months that are ticked. */
  const [typed, setTyped] = useState<string | null>(null);
  const [date, setDate] = useState(paymentDate);
  const [errors, setErrors] = useState<FormErrors>({});
  const [duplicate, setDuplicate] = useState<PossibleDuplicate | null>(null);

  const months = payableMonths(installments, yearLabel);
  const mine = `${box.student.id}/${month}`;
  const picked = months.filter((m) => m.key === mine || also.includes(m.key));
  const others = months.filter((m) => m.key !== mine);
  const need = sumAmounts(picked.map((m) => m.left));
  const amountText = typed ?? amountField(need);
  const amount = parseAmount(amountText);
  const paper = isPaper(row.method);
  const bill = row.method === 'BILL_OF_EXCHANGE';
  const canRecord = !readOnly && account.allowedActions.includes('RECORD_PAYMENT');
  const withCredit = !readOnly && account.allowedActions.includes('USE_CREDIT');

  function changed() {
    if (failure) setFailure(null);
    setErrors({});
  }
  const patch = (next: Partial<MeansRow>) => {
    changed();
    setRow((r) => ({ ...r, ...next }));
  };
  const toggle = (key: string) => {
    changed();
    setTyped(null);
    setAlso((keys) => (keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key]));
  };
  /** A transfer is dated by the payment: the window asks for its reference only. */
  const rows = [
    { ...row, amount: amountText, ...(row.method === 'TRANSFER' && { date }) },
  ] satisfies MeansRow[];

  function save(confirmed: boolean) {
    if (!amount) return;
    const sharing = shareOut(picked, amount);
    const input = {
      tenantId,
      establishmentId,
      idempotencyKey,
      familyId: family.id,
      payerGuardianId: (guardians.find((g) => g.primary) ?? guardians[0])?.id ?? '',
      paymentDate: date,
      means: meansInput(rows),
      sharing,
      confirmPossibleDuplicate: confirmed,
    };
    onPending(true);
    run(() => action(input), {
      onSuccess: ({ paymentId, receipt }) => {
        onPending(false);
        onDone({
          paymentId,
          text: t('toast.savedBox', {
            amount: formatMoney(amount, locale),
            method: tp(`method.${row.method}`),
            receipt: receiptNumber(receipt),
          }),
        });
      },
      onFailure: (f) => {
        onPending(false);
        setDuplicate(null);
        if (f.duplicate) {
          setFailure(null);
          setDuplicate(f.duplicate);
        } else if (f.fieldErrors) {
          const placed = placeErrors(f.fieldErrors, rows, sharing);
          if (Object.keys(placed).some((k) => k !== 'form')) setFailure(null);
          setErrors(placed);
        }
        if (f.code === 'resource.conflict' || f.code === 'payment.exceedsInstallment') onStale();
      },
    });
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (pending || !canRecord) return;
    const found = validate({ rows, date, typed: null }, account, today);
    if (amount && compareAmounts(amount, need) > 0) found['m0.amount'] = 'tooMuch';
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first) {
      document.getElementById(`window-${first.replace('m0.', '')}`)?.focus();
      return;
    }
    save(false);
  }

  const field = (name: string) => {
    const code = errors[name === 'paymentDate' ? name : `m0.${name}`];
    return {
      id: `window-${name}`,
      error:
        code === 'tooMuch'
          ? t('window.tooMuch', { amount: formatMoney(need, locale) })
          : code && errorText(code),
    };
  };
  const dateField = (name: string) => {
    const { id, error } = field(name);
    return { id, 'data-testid': id, errorMessage: error || undefined };
  };
  const monthText = (m: string, short = false) =>
    m === BEFORE
      ? t('grid.before')
      : short
        ? shortMonthName(m, locale)
        : monthName(m, locale, false);

  return (
    <form noValidate onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
      <Body
        footer={
          <>
            <Link
              href={newPaymentHref(establishmentId, family.id)}
              prefetch={false}
              className={buttonVariants({ variant: 'link', className: 'me-auto px-0' })}
              data-testid="window-several"
            >
              {t('window.severalMeans')}
            </Link>
            <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
              {t('window.close')}
            </Button>
            {canRecord && (
              <Button type="submit" disabled={pending} data-testid="window-save">
                {pending
                  ? t('window.saving')
                  : t('window.save', { amount: amount ? formatMoney(amount, locale) : '' })}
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
        <ul data-testid="window-fees">
          {box.installments.map((i) => (
            <LineItem key={i.id} label={feeName(i, locale)} amount={i.amount} />
          ))}
          {box.payments.map((p) => (
            <LineItem
              key={p.means.id}
              label={
                <span className="text-muted-foreground">
                  {t('window.received', {
                    means: p.means.date
                      ? meansText(p.means)
                      : `${meansText(p.means)} · ${dayText(p.paymentDate)}`,
                  })}
                </span>
              }
              amount={p.amountHere}
            >
              {p.means.status === 'REJECTED' && (
                <Badge variant="destructive">{t('state.REJECTED')}</Badge>
              )}
              <Button
                type="button"
                variant="link"
                size="sm"
                onClick={() => onSee(p.means.id)}
                data-testid="window-see"
              >
                {t('window.see')}
              </Button>
            </LineItem>
          ))}
          <LineItem label={t('window.left')} amount={box.cell.left} strong />
        </ul>
        {box.openingPayment && <PaidBefore payment={box.openingPayment} />}
        {withCredit && !isZero(balance.credit) && (
          <Notice
            tone="info"
            role="note"
            testId="window-credit"
            action={
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onUseCredit}
                data-testid="window-use-credit"
              >
                {t('window.useCredit')}
              </Button>
            }
          >
            {t('window.credit', { amount: formatMoney(balance.credit, locale) })}
          </Notice>
        )}
        {canRecord && (
          <fieldset disabled={pending} className="flex min-w-0 flex-col gap-4">
            {others.length > 0 && (
              <div
                role="group"
                aria-label={t('window.also')}
                className="flex flex-col gap-2"
                data-testid="window-others"
              >
                <span aria-hidden className="font-semibold">
                  {t('window.also')}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {(all ? others : others.slice(0, FIRST)).map((m) => {
                    const on = also.includes(m.key);
                    const who = m.studentId === box.student.id ? '' : ` · ${nameOf(m.studentId)}`;
                    return (
                      <Button
                        key={m.key}
                        type="button"
                        size="sm"
                        variant={on ? 'secondary' : 'outline'}
                        aria-pressed={on}
                        className="max-md:h-11"
                        onClick={() => toggle(m.key)}
                        data-testid={`also-${m.month}`}
                      >
                        {on ? (
                          <CheckIcon data-icon="inline-start" />
                        ) : (
                          <PlusIcon data-icon="inline-start" />
                        )}
                        {monthText(m.month, true)}
                        {who}{' '}
                        <bdi dir="ltr" className="font-semibold tabular-nums">
                          {boxAmount(m.left)}
                        </bdi>
                      </Button>
                    );
                  })}
                  {!all && others.length > FIRST && (
                    <Button
                      type="button"
                      size="sm"
                      variant="link"
                      onClick={() => setAll(true)}
                      data-testid="window-more"
                    >
                      {t('window.more', { n: others.length - FIRST })}
                    </Button>
                  )}
                </div>
              </div>
            )}
            <div role="group" aria-label={t('window.method')} className="flex flex-col gap-2">
              <span aria-hidden className="font-semibold">
                {t('window.method')}
              </span>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {METHODS.map((m: PaymentMethod) => (
                  <Button
                    key={m}
                    type="button"
                    variant={m === row.method ? 'default' : 'outline'}
                    aria-pressed={m === row.method}
                    className="max-md:h-11"
                    onClick={() => patch({ method: m })}
                    data-testid={`window-${m}`}
                  >
                    {tp(`method.${m}`)}
                  </Button>
                ))}
              </div>
            </div>
            <div className="grid items-start gap-3 sm:grid-cols-2">
              <MoneyField
                {...field('amount')}
                label={t('window.amount')}
                value={amountText}
                onValueChange={(value) => {
                  changed();
                  setTyped(value);
                }}
                inputMode="decimal"
                aria-required
              />
              <FieldDate
                {...dateField('paymentDate')}
                label={t('window.date')}
                min={account.earliestPaymentDate}
                max={today}
                value={date}
                onValueChange={(value) => {
                  changed();
                  setDate(value);
                }}
                aria-required
              />
            </div>
            {paper && (
              <div className="grid items-start gap-3 rounded-lg bg-muted p-3 sm:grid-cols-2">
                <BankField
                  {...field('bank')}
                  label={bill ? t('window.bankOptional') : t('window.bank')}
                  value={row.bank}
                  onValueChange={(bank) => patch({ bank })}
                  banks={BANKS}
                  maxLength={100}
                  aria-required={!bill || undefined}
                />
                <MoneyField
                  {...field('number')}
                  label={bill ? t('window.numberOptional') : t('window.number')}
                  value={row.number}
                  onValueChange={(number) => patch({ number })}
                  maxLength={50}
                  aria-required={!bill || undefined}
                />
                <FieldDate
                  {...dateField('date')}
                  label={t('window.paperDate')}
                  value={row.date}
                  onValueChange={(value) => patch({ date: value })}
                  aria-required
                />
                <MoneyField
                  {...field('holder')}
                  label={t('window.holder')}
                  value={row.holder}
                  onValueChange={(holder) => patch({ holder })}
                  maxLength={200}
                  dir="auto"
                />
              </div>
            )}
            {row.method === 'TRANSFER' && (
              <MoneyField
                {...field('number')}
                label={t('window.reference')}
                value={row.number}
                onValueChange={(number) => patch({ number })}
                maxLength={50}
                aria-required
              />
            )}
            {picked.length > 1 && (
              <p className="flex justify-between gap-3 font-semibold" aria-live="polite">
                <span>{t('window.total')}</span>
                <Amount value={need} />
              </p>
            )}
          </fieldset>
        )}
      </Body>
      {duplicate && (
        <DuplicateDialog
          found={duplicate}
          pending={pending}
          onBack={() => setDuplicate(null)}
          onConfirm={() => save(true)}
        />
      )}
    </form>
  );
}
