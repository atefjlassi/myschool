'use client';

import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { FieldSelect } from '@/components/FieldSelect';
import { Notice } from '@/components/Notice';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { ReasonField } from '@/features/fees/components/DiscountDialogs';
import { monthOf } from '@/features/fees/student';
import { ActionErrorMessage } from '@/features/platform/ActionErrorMessage';
import { isPlainDate } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { MeansStatusBadge, useMeansText } from '../../components/bits';
import { MoneyField, useErrorText } from '../../components/MoneyField';
import { dayText, isolate, receiptNumber } from '../../format';
import { type PaymentMeansAction, REJECTION_REASONS, type RejectionReason } from '../../types';
import { useMoneyAction } from '../../use-money-action';
import { Body, type WindowActions } from './MonthWindow';
import { Covers, linesOf, type PanelProps, PaymentLink } from './PaidPanel';

export const PAPER_STATES = ['RECEIVED', 'DEPOSITED', 'CLEARED', 'REJECTED', 'RETURNED'] as const;
export type PaperState = (typeof PAPER_STATES)[number];

type Means = { status?: string | null; depositedOn?: string | null };

/** Where the cheque is: "Remis à la banque" is a date, not a status (ADR-0026 point 4). */
export const paperState = ({ status, depositedOn }: Means): PaperState =>
  status === 'RECEIVED' && depositedOn ? 'DEPOSITED' : ((status ?? 'RECEIVED') as PaperState);

/** The action that leads to a state; `null`: not from here, or not with this role. */
export function actionTo(
  to: PaperState,
  means: Means & { allowedActions: readonly PaymentMeansAction[] },
): PaymentMeansAction | null {
  const now = paperState(means);
  if (to === now) return null;
  const wanted: PaymentMeansAction | null =
    now === 'RECEIVED' || now === 'DEPOSITED'
      ? {
          RECEIVED: 'UNDO_DEPOSIT' as const,
          DEPOSITED: 'DEPOSIT' as const,
          CLEARED: 'CLEAR' as const,
          REJECTED: 'REJECT' as const,
          // Not while it is at the bank (AC-27).
          RETURNED: now === 'DEPOSITED' ? null : ('RETURN' as const),
        }[to]
      : // Put back: where it was, the deposit date is kept.
        to === (means.depositedOn ? 'DEPOSITED' : 'RECEIVED')
        ? 'PUT_BACK'
        : null;
  return wanted && means.allowedActions.includes(wanted) ? wanted : null;
}

/** A month covered by a cheque or a traite: where it is, and what changes with another status (AC-51). */
export function PaperPanel({
  tenantId,
  establishmentId,
  payment: p,
  students,
  today,
  readOnly,
  canChange,
  list,
  actions,
  onBack,
  onPending,
  onStale,
  onClose,
  onDone,
}: PanelProps & {
  /** OWNER, DIRECTOR or ACCOUNTANT. */
  canChange: boolean;
  actions: WindowActions;
}) {
  const t = useTranslations('tracking');
  const tp = useTranslations('payments');
  const locale = useLocale();
  const meansText = useMeansText();
  const { means } = p;
  const now = paperState(means);
  const earliest =
    means.depositedOn && now === 'DEPOSITED' && means.depositedOn > p.paymentDate
      ? means.depositedOn
      : p.paymentDate;
  const errorText = useErrorText(earliest);
  const { pending, failure, run, setFailure } = useMoneyAction();
  const [to, setTo] = useState<PaperState>(now);
  const [date, setDate] = useState(today);
  const [bankReason, setBankReason] = useState<RejectionReason | ''>('');
  const [reason, setReason] = useState('');
  const [asked, setAsked] = useState(false);

  const action = actionTo(to, means);
  const dated = !!action && action !== 'UNDO_DEPOSIT' && action !== 'PUT_BACK';
  const dateCode = !dated
    ? null
    : !isPlainDate(date)
      ? 'date'
      : date > today
        ? 'future'
        : date < earliest
          ? 'tooEarly'
          : null;
  const dateError =
    (asked && dateCode) || failure?.fieldErrors?.date
      ? dateCode === 'tooEarly'
        ? t('cheques.beforePayment', { date: dayText(earliest) })
        : errorText(dateCode ?? 'invalid')
      : undefined;
  const n = new Set(linesOf(p).map((l) => `${monthOf(l)}/${l.student?.id}`)).size;
  const bad = to === 'REJECTED' || to === 'RETURNED';
  const change = canChange && !readOnly;
  const early =
    to === 'DEPOSITED' && means.method === 'CHEQUE' && !!means.date && isPlainDate(date)
      ? means.date > date
      : false;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (pending || !action) return;
    setAsked(true);
    if (dateCode) return document.getElementById('paper-date')?.focus();
    if (action === 'REJECT' && !bankReason) {
      return document.getElementById('paper-bank-reason')?.focus();
    }
    if (action === 'RETURN' && !reason.trim()) {
      return document.getElementById('paper-reason')?.focus();
    }
    const one = {
      tenantId,
      establishmentId,
      paymentId: p.paymentId,
      paymentMeansId: means.id,
      version: p.paymentVersion,
    };
    const several = {
      tenantId,
      establishmentId,
      cheques: [{ id: means.id, version: p.paymentVersion }],
    };
    const send = {
      CLEAR: () => actions.clear({ ...one, date }),
      REJECT: () => actions.reject({ ...one, date, reason: bankReason as RejectionReason }),
      RETURN: () => actions.return({ ...one, date, reason }),
      PUT_BACK: () => actions.putBack(one),
      DEPOSIT: () => actions.deposit({ ...several, date }),
      UNDO_DEPOSIT: () => actions.undoDeposit(several),
    }[action];
    onPending(true);
    run(send, {
      onSuccess: () => {
        onPending(false);
        onDone({ text: t('toast.cheque', { means: meansText(means), status: t(`state.${to}`) }) });
      },
      onFailure: ({ code }) => {
        onPending(false);
        if (code === 'resource.conflict') onStale();
      },
    });
  }

  return (
    <form noValidate onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
      <Body
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={onBack ?? onClose}
              data-testid="window-close"
            >
              {t('window.close')}
            </Button>
            {change && (
              <Button type="submit" disabled={pending || !action} data-testid="paper-save">
                {pending ? t('window.saving') : t('window.saveStatus')}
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
        {list}
        <div className="flex flex-col gap-1.5 rounded-lg border border-dashed border-success/70 bg-success/10 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">{meansText(means)}</span>
            <strong className="text-lg font-semibold">{formatMoney(means.amount, locale)}</strong>
          </div>
          <p className="flex flex-wrap gap-x-4 text-sm text-muted-foreground">
            {means.holderName && (
              <span>{tp('detail.holder', { name: isolate(means.holderName) })}</span>
            )}
            <span>{tp('receiptNo', { number: receiptNumber(p.receipt) })}</span>
            {means.depositedOn && (
              <span>{tp('detail.depositedOn', { date: dayText(means.depositedOn) })}</span>
            )}
            {means.rejectionReason && <span>{tp(`reason.${means.rejectionReason}`)}</span>}
          </p>
        </div>
        <Covers payment={p} students={students} title={t('window.pays')} />
        <section className="flex flex-col gap-1.5">
          <h3 id="paper-status" className="font-semibold">
            {t('window.status')}
          </h3>
          {!change ? (
            <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <MeansStatusBadge
                status={means.status ?? 'RECEIVED'}
                depositedOn={means.depositedOn}
              />
              {!canChange && t('window.statusReadOnly')}
            </p>
          ) : (
            <RadioGroup
              aria-labelledby="paper-status"
              value={to}
              onValueChange={(value) => {
                setTo(value as PaperState);
                setAsked(false);
                setFailure(null);
              }}
              data-testid="paper-states"
            >
              {PAPER_STATES.map((state) => {
                const possible = state === now || actionTo(state, means) !== null;
                return (
                  <Label
                    key={state}
                    className="relative flex min-h-11 items-center gap-2.5 rounded-lg border px-3 py-1.5 leading-snug font-normal has-data-checked:border-primary has-data-checked:bg-accent has-data-disabled:opacity-60"
                  >
                    <RadioGroupItem
                      value={state}
                      disabled={!possible || pending}
                      data-testid={`paper-${state}`}
                    />
                    <span className="flex-1">
                      <span className="font-medium">{t(`state.${state}`)}</span>
                      <span className="text-muted-foreground">
                        {' · '}
                        {state === 'RETURNED' && now === 'DEPOSITED'
                          ? t('window.depositFirst')
                          : t(`stateHelp.${state}`)}
                      </span>
                    </span>
                    {state === now && <Badge variant="secondary">{t('window.current')}</Badge>}
                  </Label>
                );
              })}
            </RadioGroup>
          )}
        </section>
        {action && (
          <>
            {dated && (
              <div className="grid items-start gap-3 sm:grid-cols-2">
                <MoneyField
                  id="paper-date"
                  type="date"
                  label={t('window.statusDate')}
                  min={earliest}
                  max={today}
                  value={date}
                  onValueChange={setDate}
                  aria-required
                  error={dateError}
                />
                {action === 'REJECT' && (
                  <FieldSelect
                    id="paper-bank-reason"
                    label={t('window.rejectReason')}
                    value={bankReason}
                    placeholder={t('window.choose')}
                    options={REJECTION_REASONS.map((r) => ({
                      value: r,
                      label: tp(`reason.${r}`),
                    }))}
                    onValueChange={(r) => setBankReason(r as RejectionReason | '')}
                    aria-required
                    error={asked && !bankReason ? 'pick' : undefined}
                    errorMessage={errorText('pick')}
                    data-testid="paper-bank-reason"
                  />
                )}
              </div>
            )}
            {action === 'RETURN' && (
              <ReasonField
                id="paper-reason"
                value={reason}
                onChange={setReason}
                missing={asked && !reason.trim()}
                error={failure?.fieldErrors?.reason}
              />
            )}
            <Notice tone={bad ? 'warning' : 'info'} role="note" testId="paper-effect">
              {t(`stateEffect.${to}`, { n })}
            </Notice>
            {early && (
              <Notice tone="warning" role="note" testId="paper-early">
                {t('window.earlyCheque')}
              </Notice>
            )}
          </>
        )}
        <PaymentLink establishmentId={establishmentId} payment={p} />
      </Body>
    </form>
  );
}
