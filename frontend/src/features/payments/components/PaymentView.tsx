'use client';

import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { PageTitle } from '@/components/PageTitle';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useHydrated } from '@/components/use-hydrated';
import { Amount } from '@/features/fees/components/bits';
import { Card, DoneStatus } from '@/features/students/components/bits';
import { establishmentName } from '@/features/students/names';
import { Link } from '@/i18n/navigation';
import { todayInTunis } from '@/lib/dates';
import { formatMoney, isZero } from '@/lib/money';
import type {
  cancelPayment,
  cancelRefund,
  clearMeans,
  putBackMeans,
  recordRefund,
  rejectMeans,
  returnMeans,
  undoCreditUse,
} from '../actions';
import {
  coverText,
  dayText,
  groupLines,
  isolate,
  paperOf,
  personText,
  receiptNumber,
  severalYears,
  timeText,
} from '../format';
import { forgetReceipt } from '../receipt-store';
import type {
  Payment,
  PaymentCreditUse,
  PaymentHistoryItem,
  PaymentLine,
  PaymentMeans,
  Refund,
} from '../types';
import {
  BackLink,
  DangerNote,
  GroupRow,
  MeansStatusBadge,
  PaymentStatusBadge,
  useFamilyText,
  useFirstNames,
  useMeansText,
  useStaffName,
} from './bits';
import { CancelRefundDialog, RefundDialog, UndoCreditDialog } from './CreditDialogs';
import {
  CancelPaymentDialog,
  ClearDialog,
  PutBackDialog,
  RejectDialog,
  ReturnDialog,
} from './MeansDialogs';
import { ReceiptButtons } from './ReceiptButtons';

export type PaymentActions = {
  cancel: typeof cancelPayment;
  clear: typeof clearMeans;
  reject: typeof rejectMeans;
  return: typeof returnMeans;
  putBack: typeof putBackMeans;
  undoCredit: typeof undoCreditUse;
  refund: typeof recordRefund;
  cancelRefund: typeof cancelRefund;
};

type Opened =
  | { kind: 'cancel' }
  | { kind: 'refund' }
  | { kind: 'CLEAR' | 'REJECT' | 'RETURN' | 'PUT_BACK'; id: string }
  | { kind: 'undo'; id: string }
  | { kind: 'cancelRefund'; id: string };

const DIALOGS = {
  CLEAR: { Dialog: ClearDialog, action: 'clear', text: 'clear' },
  REJECT: { Dialog: RejectDialog, action: 'reject', text: 'reject' },
  RETURN: { Dialog: ReturnDialog, action: 'return', text: 'return' },
  PUT_BACK: { Dialog: PutBackDialog, action: 'putBack', text: 'putBack' },
} as const;

/** Of the lines of a means: the student is a part of the line, not of the account. */
const toLines = (lines: readonly PaymentLine[]) =>
  lines.map((l) => ({ ...l, studentId: l.student?.id ?? '', full: l.installmentAmount ?? null }));

/**
 * A payment (F-105 screen 4, AC-18 to AC-23, AC-26, AC-37 to AC-39): means and their status, what
 * each one pays, refunds, history. The buttons come from the actions the API allows.
 */
export function PaymentView({
  tenantId,
  payment: p,
  readOnly,
  actions,
}: {
  tenantId: string;
  payment: Payment;
  /** Suspended organization: nothing can be written. */
  readOnly: boolean;
  actions: PaymentActions;
}) {
  const t = useTranslations('payments');
  const locale = useLocale();
  const hydrated = useHydrated();
  const familyText = useFamilyText();
  const meansText = useMeansText();
  const staffName = useStaffName();
  const [opened, setOpened] = useState<Opened | null>(null);
  /** Number of actions done here: the title takes the focus after each one. */
  const [saved, setSaved] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (saved === 0) return;
    // After the dialog gave the focus back to its button, which the new status may remove.
    const timer = setTimeout(() => root.current?.querySelector('h1')?.focus(), 100);
    return () => clearTimeout(timer);
  }, [saved]);
  const open = (next: Opened) => setOpened(next);
  const close = () => setOpened(null);
  const done = () => {
    // Refunds and uses of the credit are not on the paper.
    if (opened && !['refund', 'undo', 'cancelRefund'].includes(opened.kind)) forgetReceipt();
    close();
    setSaved((n) => n + 1);
  };
  const { family, establishment, cancellation } = p;
  const students = [
    ...family.students,
    ...p.means.flatMap((m) =>
      [...m.lines, ...m.creditUses.flatMap((u) => u.lines)].flatMap((l) =>
        l.student ? [l.student] : [],
      ),
    ),
  ];
  const nameOf = useFirstNames(students);
  const allLines = p.means.flatMap((m) => [...m.lines, ...m.creditUses.flatMap((u) => u.lines)]);
  const withYear = severalYears(allLines);
  const recordedDay = todayInTunis(new Date(p.recordedAt));
  const can = (action: Payment['allowedActions'][number]) =>
    !readOnly && p.allowedActions.includes(action);

  const rows = (lines: readonly PaymentLine[]) =>
    groupLines(toLines(lines), locale).map((g) => (
      <GroupRow
        key={g.key}
        group={g}
        name={nameOf(g.studentId)}
        withYear={withYear}
        struck={!lines[0].live}
      />
    ));
  const cover = (lines: readonly PaymentLine[]) =>
    coverText(groupLines(toLines(lines), locale), nameOf, locale, withYear);

  return (
    <div ref={root} className="flex flex-col gap-4" data-testid="payment-page">
      <BackLink href={`/payments?${new URLSearchParams({ establishment: establishment.id })}`}>
        {t('back')}
      </BackLink>
      <div className="flex flex-wrap items-start justify-between gap-3 page-banner">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <PageTitle testId="payment-title">
              {t('detail.title', { amount: formatMoney(p.total, locale) })}
            </PageTitle>
            <PaymentStatusBadge status={p.status} />
          </div>
          <p className="text-gray-600 dark:text-gray-400">
            {family.visible ? (
              <Link
                href={`/families/${family.id}`}
                prefetch={false}
                className="font-medium text-brand-600 hover:underline dark:text-brand-400"
                data-testid="payment-family"
              >
                {familyText(family)}
              </Link>
            ) : (
              <span data-testid="payment-family">{familyText(family)}</span>
            )}{' '}
            · {t('receiptNo', { number: receiptNumber(p.receipt) })} ·{' '}
            {establishmentName(establishment, locale)}
          </p>
        </div>
        {can('CANCEL') && (
          <Button
            variant="outline"
            className="h-11 border-red-300 text-red-700 hover:text-red-700 max-sm:w-full dark:text-red-400"
            disabled={!hydrated}
            onClick={() => open({ kind: 'cancel' })}
            data-testid="payment-cancel"
          >
            {t('detail.cancel')}
          </Button>
        )}
      </div>
      <ReceiptButtons
        receiptRef={{ establishmentId: establishment.id, paymentId: p.id, paper: paperOf(p) }}
        readOnly={readOnly}
        arabicAvailable={p.receipt.arabicAvailable}
        primary={!cancellation}
      />
      <DoneStatus message={saved ? t('saved') : null} />
      {cancellation && (
        <DangerNote testId="payment-cancelled">
          {t.rich('detail.cancelled', {
            date: dayText(todayInTunis(new Date(cancellation.cancelledAt))),
            name: staffName(cancellation.cancelledBy),
            reason: isolate(cancellation.reason),
            b: (chunks) => <strong className="font-semibold">{chunks}</strong>,
          })}
          {cancellation.samePerson && ` ${t('detail.samePerson')}`}
        </DangerNote>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card title={t('detail.means')} testId="payment-means">
          <ul className="divide-y divide-gray-200 dark:divide-gray-800">
            {p.means.map((m) => (
              <li key={m.id} className="flex flex-col gap-1.5 py-3 first:pt-0" data-testid="means">
                <div className="flex flex-wrap items-start justify-between gap-x-3">
                  <span className="min-w-0 flex-1 basis-48 text-gray-800 dark:text-white/90">
                    {meansText(m)}
                    {m.holderName && (
                      <span className="block meta-line">
                        {t('detail.holder', { name: isolate(m.holderName) })}
                      </span>
                    )}
                  </span>
                  <strong className="font-semibold text-gray-800 dark:text-white/90">
                    <Amount value={m.amount} />
                  </strong>
                </div>
                {m.status && (
                  <div className="flex flex-wrap items-center gap-2">
                    <MeansStatusBadge status={m.status} />
                    {m.statusDate && <span className="meta-line">{statusDetail(m)}</span>}
                  </div>
                )}
                {!readOnly && m.allowedActions.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {m.allowedActions.map((a) => (
                      <Button
                        key={a}
                        variant="outline"
                        size="sm"
                        className={
                          a === 'REJECT'
                            ? 'border-red-300 text-red-700 hover:text-red-700 max-md:h-11 dark:text-red-400'
                            : 'max-md:h-11'
                        }
                        disabled={!hydrated}
                        // Same words on several cheques: each button has its own name.
                        aria-label={t('form.actionNamed', {
                          action: t(`detail.${DIALOGS[a].text}`),
                          name: `${t(`method.${m.method}`)} ${m.number ?? ''}`.trim(),
                        })}
                        onClick={() => open({ kind: a, id: m.id })}
                        data-testid={`means-${a}`}
                      >
                        {t(`detail.${DIALOGS[a].text}`)}
                      </Button>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
          <p className="text-sm text-gray-600 dark:text-gray-400" data-testid="payment-people">
            {[
              t('detail.paidBy', {
                name: personText(p.payer, locale),
                date: dayText(p.paymentDate),
              }),
              t('detail.receivedBy', { name: staffName(p.recordedBy) }),
              recordedDay !== p.paymentDate &&
                t('detail.recordedOn', { date: dayText(recordedDay) }),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </Card>

        <Card
          title={t('detail.sharing')}
          testId="payment-sharing"
          actions={
            can('REFUND_CREDIT') && (
              <Button
                variant="outline"
                size="sm"
                className="max-md:h-11"
                disabled={!hydrated}
                onClick={() => open({ kind: 'refund' })}
                data-testid="refund-open"
              >
                {t('detail.refund')}
              </Button>
            )
          }
        >
          <ul className="divide-y divide-gray-200 dark:divide-gray-800">
            {p.means.map((m) => {
              const dead = !!cancellation || m.status === 'REJECTED' || m.status === 'RETURNED';
              return (
                <li key={m.id} className="flex flex-col gap-1.5 py-3 text-sm first:pt-0">
                  <h3 className="flex flex-wrap items-center gap-2 font-semibold text-gray-800 dark:text-white/90">
                    {t(`method.${m.method}`)} {m.number && <bdi>{m.number}</bdi>}
                    {dead && (
                      <Badge color="gray" size="sm">
                        {t('detail.dead')}
                      </Badge>
                    )}
                  </h3>
                  {m.lines.length > 0 &&
                    (p.means.length > 4 ? (
                      <details>
                        <summary className="cursor-pointer py-1 max-md:py-2.5">
                          {cover(m.lines)}
                        </summary>
                        <ul>{rows(m.lines)}</ul>
                      </details>
                    ) : (
                      <ul>{rows(m.lines)}</ul>
                    ))}
                  {m.creditUses.map((use) => (
                    <CreditUse
                      key={use.id}
                      use={use}
                      onUndo={
                        !readOnly && use.canUndo
                          ? () => open({ kind: 'undo', id: use.id })
                          : undefined
                      }
                    >
                      {rows(use.lines)}
                    </CreditUse>
                  ))}
                  {!dead && !isZero(m.credit) && (
                    <p
                      className="flex justify-between gap-3 py-1.5 font-semibold text-gray-800 dark:text-white/90"
                      data-testid="means-credit"
                    >
                      <span>{t('detail.creditLeft')}</span>
                      <Amount value={m.credit} />
                    </p>
                  )}
                </li>
              );
            })}
            {p.refunds.map((r) => (
              <li
                key={r.id}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3 text-sm"
                data-testid="payment-refund"
              >
                <div className="min-w-0 flex-1 basis-44">
                  <strong className="font-semibold">{t('detail.refunded')}</strong>{' '}
                  {r.cancellation && (
                    <Badge color="gray" size="sm">
                      {t('status.CANCELLED')}
                    </Badge>
                  )}
                  <span className="block meta-line">
                    {dayText(r.refundDate)} · {t(`method.${r.method}`)} · {isolate(r.reason)}
                  </span>
                </div>
                {r.cancellation ? (
                  <s className="text-gray-600">
                    <Amount value={r.amount} />
                  </s>
                ) : (
                  <strong className="font-semibold">
                    <Amount value={r.amount} />
                  </strong>
                )}
                {!readOnly && r.canCancel && (
                  <Button
                    variant="link"
                    className="text-red-700 max-md:min-h-11 dark:text-red-400"
                    disabled={!hydrated}
                    onClick={() => open({ kind: 'cancelRefund', id: r.id })}
                    data-testid="refund-cancel"
                  >
                    {t('detail.cancelRefund')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card title={t('detail.history')} testId="payment-history">
        <ol className="divide-y divide-gray-200 text-sm dark:divide-gray-800">
          {p.history.map((h, i) => (
            <li key={i} className="flex flex-wrap gap-x-4 gap-y-0.5 py-2.5" data-type={h.type}>
              <span className="min-w-28 meta-line tabular-nums">
                {dayText(todayInTunis(new Date(h.at)))} {timeText(h.at)}
              </span>
              <span className="min-w-0 flex-1 basis-56 text-gray-800 dark:text-white/90">
                {historyText(h)}
                <span className="block meta-line">
                  {[
                    staffName(h.by),
                    h.rejectionReason && t(`reason.${h.rejectionReason}`),
                    h.reason && isolate(h.reason),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
            </li>
          ))}
        </ol>
      </Card>
      {opened && dialogOf(opened)}
    </div>
  );

  /** "le 08/10/2026 · Compte fermé". */
  function statusDetail(m: PaymentMeans): string {
    return [
      t('detail.on', { date: dayText(m.statusDate!) }),
      m.rejectionReason && t(`reason.${m.rejectionReason}`),
      m.returnReason && isolate(m.returnReason),
    ]
      .filter(Boolean)
      .join(' · ');
  }

  function historyText(h: PaymentHistoryItem): string {
    const means = p.means.find((m) => m.id === h.paymentMeansId);
    return t(`history.${h.type}`, {
      means: means ? meansText(means) : '',
      date: dayText(h.date ?? todayInTunis(new Date(h.at))),
      amount: h.amount ? formatMoney(h.amount, locale) : '',
    });
  }

  function dialogOf(o: Opened): ReactNode {
    const base = { tenantId, onClose: close, onDone: done };
    const establishmentId = establishment.id;
    if (o.kind === 'cancel') {
      return (
        <CancelPaymentDialog
          {...base}
          payment={p}
          action={actions.cancel}
          onCancelRefund={(refund: Refund) => open({ kind: 'cancelRefund', id: refund.id })}
        />
      );
    }
    if (o.kind === 'refund') {
      return (
        <RefundDialog
          {...base}
          establishmentId={establishmentId}
          family={family}
          balance={p.balance}
          action={actions.refund}
        />
      );
    }
    if (o.kind === 'undo') {
      const use = p.means.flatMap((m) => m.creditUses).find((u) => u.id === o.id);
      return (
        use && (
          <UndoCreditDialog
            {...base}
            establishmentId={establishmentId}
            use={use}
            version={p.version}
            students={students}
            action={actions.undoCredit}
          />
        )
      );
    }
    if (o.kind === 'cancelRefund') {
      const refund = p.refunds.find((r) => r.id === o.id);
      return (
        refund && (
          <CancelRefundDialog
            {...base}
            establishmentId={establishmentId}
            refund={refund}
            students={students}
            action={actions.cancelRefund}
          />
        )
      );
    }
    const means = p.means.find((m) => m.id === o.id);
    if (!means) return null;
    const shared = { ...base, payment: p, means };
    switch (o.kind) {
      case 'CLEAR':
        return <ClearDialog {...shared} action={actions.clear} />;
      case 'REJECT':
        return <RejectDialog {...shared} action={actions.reject} />;
      case 'RETURN':
        return <ReturnDialog {...shared} action={actions.return} />;
      case 'PUT_BACK':
        return <PutBackDialog {...shared} action={actions.putBack} />;
    }
  }
}

function CreditUse({
  use,
  onUndo,
  children,
}: {
  use: PaymentCreditUse;
  onUndo?: () => void;
  children: ReactNode;
}) {
  const t = useTranslations('payments');
  const hydrated = useHydrated();
  return (
    <div className="border-s-3 border-brand-200 ps-2.5" data-testid="credit-use">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <span className="meta-line">
          {t('detail.creditUsed', { date: dayText(todayInTunis(new Date(use.usedAt))) })}
        </span>
        {onUndo && (
          <Button
            variant="link"
            className="max-md:min-h-11"
            disabled={!hydrated}
            onClick={onUndo}
            data-testid="credit-undo"
          >
            {t('detail.undo')}
          </Button>
        )}
      </div>
      <ul>{children}</ul>
    </div>
  );
}
