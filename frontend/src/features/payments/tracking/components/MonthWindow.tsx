'use client';

import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { SHEET_CONTENT } from '@/components/bottom-sheet';
import { Notice } from '@/components/Notice';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useBff } from '@/features/enrollment/use-bff';
import { Amount } from '@/features/fees/components/bits';
import { monthName } from '@/features/fees/plan';
import { formatDay } from '@/lib/dates';
import { isZero } from '@/lib/money';
import { cn } from '@/lib/utils';
import type {
  cancelPayment,
  clearMeans,
  depositCheques,
  putBackMeans,
  recordPayment,
  rejectMeans,
  returnMeans,
  spendCredit,
  undoClick,
  undoDeposits,
} from '../../actions';
import { dayText, ltr, personText } from '../../format';
import type { AccountStudent, GridMonth, GridMonthAnswer, GridPayment } from '../../types';
import { MeansStatusBadge, useMeansText, useStaffName } from '../../components/bits';
import { UseCreditDialog } from '../../components/CreditDialogs';
import { BEFORE } from '../grid';
import { CancelPanel } from './CancelPanel';
import { PaidPanel } from './PaidPanel';
import { PaperPanel } from './PaperPanel';
import { PayPanel } from './PayPanel';

export type WindowActions = {
  record: typeof recordPayment;
  spendCredit: typeof spendCredit;
  undo: typeof undoClick;
  cancel: typeof cancelPayment;
  deposit: typeof depositCheques;
  undoDeposit: typeof undoDeposits;
  clear: typeof clearMeans;
  reject: typeof rejectMeans;
  return: typeof returnMeans;
  putBack: typeof putBackMeans;
};

/** What the page says once the window has closed. */
export type WindowResult = {
  text: string;
  /** To print its receipt. */
  paymentId?: string;
};

export type WindowTarget = { studentId: string; month: string; student: AccountStudent };

type Panel = 'pay' | 'means' | 'cancel';

/**
 * The window of a box (F-106 AC-49 to AC-54): what is left and how it is paid, or what paid it. From the
 * bottom of the screen on a phone. The main button stays in view (README, choice 15).
 */
export function MonthWindow({
  tenantId,
  establishmentId,
  academicYearId,
  yearLabel,
  target,
  className,
  paymentDate,
  today,
  readOnly,
  canChangeStatus,
  actions,
  onClose,
  onDone,
}: {
  tenantId: string;
  establishmentId: string;
  academicYearId: string;
  yearLabel: string;
  target: WindowTarget;
  /** Of the student. */
  className: string | null;
  /** The date above the table (AC-48). */
  paymentDate: string;
  today: string;
  readOnly: boolean;
  canChangeStatus: boolean;
  actions: WindowActions;
  onClose: () => void;
  onDone: (result: WindowResult) => void;
}) {
  const t = useTranslations('tracking');
  const locale = useLocale();
  const { studentId, month } = target;
  const [attempt, setAttempt] = useState(0);
  const answer = useBff<GridMonthAnswer>(
    '/bff/grid-months',
    { establishmentId, academicYearId, studentId, month },
    { reloadKey: attempt },
  );
  const [chosen, setChosen] = useState<{ panel: Panel; meansId?: string } | null>(null);
  const [spending, setSpending] = useState(false);
  const [pending, setPending] = useState(false);
  const [changed, setChanged] = useState(false);
  const data = answer.data;
  const reload = () => {
    setChosen(null);
    setAttempt((n) => n + 1);
  };
  /** Somebody was faster: nothing is saved, and the panel starts again from what is true now (AC-55). */
  const stale = () => {
    setChanged(true);
    reload();
  };

  const title =
    month === BEFORE ? t('grid.beforeYear', { year: ltr(yearLabel) }) : monthName(month, locale);
  const open = !!data && !isZero(data.box.cell.left);
  const view = chosen ?? { panel: open ? ('pay' as const) : ('means' as const) };
  const payments = data?.box.payments ?? [];
  const current =
    payments.find((p) => p.means.id === view.meansId) ??
    // A cheque that waits is what the office has something to do about.
    payments.find((p) => p.means.status === 'RECEIVED') ??
    payments[0];
  const back = open && view.panel !== 'pay' ? () => setChosen(null) : undefined;

  if (spending && data) {
    return (
      <UseCreditDialog
        tenantId={tenantId}
        account={data.account}
        action={actions.spendCredit}
        onClose={() => setSpending(false)}
        onDone={() => onDone({ text: t('toast.creditUsed') })}
      />
    );
  }

  let body: ReactNode;
  if (answer.status === 'error' || answer.status === 'expired') {
    body = (
      <Body
        footer={
          <Button type="button" variant="outline" onClick={onClose}>
            {t('window.close')}
          </Button>
        }
      >
        <WindowError expired={answer.status === 'expired'} onRetry={reload} />
      </Body>
    );
  } else if (!data) {
    body = (
      <Body>
        <p role="status" className="py-8 text-center text-muted-foreground">
          {t('window.loading')}
        </p>
      </Body>
    );
  } else if (view.panel === 'pay') {
    body = (
      <PayPanel
        tenantId={tenantId}
        establishmentId={establishmentId}
        yearLabel={yearLabel}
        data={data}
        month={month}
        paymentDate={paymentDate}
        today={today}
        readOnly={readOnly}
        action={actions.record}
        onSee={(meansId) => setChosen({ panel: 'means', meansId })}
        onUseCredit={() => setSpending(true)}
        onStale={stale}
        onPending={setPending}
        onClose={onClose}
        onDone={onDone}
      />
    );
  } else if (!current) {
    body = (
      <Body
        footer={
          <Button type="button" variant="outline" onClick={onClose}>
            {t('window.close')}
          </Button>
        }
      >
        {data.box.openingPayment && <PaidBefore payment={data.box.openingPayment} />}
        <ul>
          {data.box.installments.map((i) => (
            <LineItem key={i.id} label={feeName(i, locale)} amount={i.amount} />
          ))}
        </ul>
      </Body>
    );
  } else if (view.panel === 'cancel') {
    body = (
      <CancelPanel
        tenantId={tenantId}
        establishmentId={establishmentId}
        payment={current}
        students={data.account.family.students}
        action={actions.cancel}
        onStale={stale}
        onPending={setPending}
        onClose={onClose}
        onDone={onDone}
      />
    );
  } else {
    const list = payments.length > 1 && (
      <PaymentChoice
        payments={payments}
        current={current.means.id}
        onPick={(meansId) => setChosen({ panel: 'means', meansId })}
      />
    );
    const shared = {
      tenantId,
      establishmentId,
      yearLabel,
      payment: current,
      students: data.account.family.students,
      today,
      readOnly,
      list,
      onBack: back,
      onPending: setPending,
      onStale: stale,
      onClose,
      onDone,
    };
    body = current.means.status ? (
      <PaperPanel
        key={current.means.id}
        {...shared}
        canChange={canChangeStatus}
        actions={actions}
      />
    ) : (
      <PaidPanel
        key={current.means.id}
        {...shared}
        actions={actions}
        onCancelAll={() => setChosen({ panel: 'cancel', meansId: current.means.id })}
      />
    );
  }

  return (
    <Dialog open onOpenChange={(next) => !next && !pending && onClose()}>
      <DialogContent
        closeLabel={t('window.close')}
        showCloseButton={!pending}
        className={cn(
          'flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg',
          SHEET_CONTENT,
          'max-md:overflow-hidden',
        )}
        data-testid="month-window"
        data-panel={view.panel}
      >
        <DialogHeader className="border-b p-4 pe-12">
          <DialogTitle className="first-letter:uppercase" data-testid="window-title">
            {view.panel === 'cancel' ? t('window.cancelTitle') : title}
          </DialogTitle>
          <DialogDescription>
            {personText(target.student, locale)}
            {className && <> · {className}</>}
          </DialogDescription>
        </DialogHeader>
        {changed && (
          <Notice tone="warning" role="alert" testId="window-changed" className="m-4 mb-0">
            {t('window.changed')}
          </Notice>
        )}
        {body}
      </DialogContent>
    </Dialog>
  );
}

/** Money paid before MySchool on this month (F-110 AC-11): no receipt, nothing to print or to cancel here. */
export function PaidBefore({ payment }: { payment: NonNullable<GridMonth['openingPayment']> }) {
  const to = useTranslations('openingBalances.where');
  const staffName = useStaffName();
  return (
    <section className="flex flex-col gap-1" data-testid="window-paid-before">
      <ul>
        <LineItem label={<strong>{to('paidBefore')}</strong>} amount={payment.amountHere} />
      </ul>
      <p className="text-sm text-muted-foreground">
        {to('noReceipt', {
          name: staffName(payment.recordedBy),
          date: ltr(formatDay(payment.recordedAt)),
        })}{' '}
        {to('notInDesk')}
      </p>
    </section>
  );
}

export const feeName = (i: { feeNameFr: string; feeNameAr?: string | null }, locale: string) =>
  locale === 'ar' && i.feeNameAr ? i.feeNameAr : i.feeNameFr;

/** The part that scrolls, and the buttons that stay. */
export function Body({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">{children}</div>
      {footer && (
        <div className="flex flex-wrap items-center justify-end gap-2 border-t bg-muted/50 p-4 max-md:*:min-h-11 max-md:*:flex-1">
          {footer}
        </div>
      )}
    </>
  );
}

export function LineItem({
  label,
  amount,
  strong = false,
  children,
}: {
  label: ReactNode;
  amount: string;
  strong?: boolean;
  children?: ReactNode;
}) {
  return (
    <li
      className={cn(
        'flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-1.5',
        strong && 'border-t font-semibold',
      )}
    >
      <span className="min-w-0 flex-1 first-letter:uppercase">{label}</span>
      {children}
      <Amount value={amount} />
    </li>
  );
}

/** Several payments on one month: which one the window is about. */
function PaymentChoice({
  payments,
  current,
  onPick,
}: {
  payments: readonly GridPayment[];
  current: string;
  onPick: (meansId: string) => void;
}) {
  const t = useTranslations('tracking');
  const meansText = useMeansText();
  return (
    <section className="flex flex-col gap-1.5" data-testid="window-payments">
      <h3 className="font-semibold">{t('window.payments')}</h3>
      <ul className="flex flex-col gap-1.5">
        {payments.map((p) => (
          <li key={p.means.id}>
            <Button
              type="button"
              variant="outline"
              aria-pressed={p.means.id === current}
              onClick={() => onPick(p.means.id)}
              className="h-auto min-h-11 w-full flex-wrap justify-start gap-x-3 gap-y-1 px-3 py-1.5 text-start font-normal whitespace-normal aria-pressed:border-primary aria-pressed:bg-accent"
              data-testid="window-payment"
            >
              <span className="min-w-0 flex-1 basis-40">
                {meansText(p.means)}
                {!p.means.date && <> · {dayText(p.paymentDate)}</>}
              </span>
              {p.means.status && (
                <MeansStatusBadge status={p.means.status} depositedOn={p.means.depositedOn} />
              )}
              <Amount value={p.amountHere} />
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function WindowError({ expired, onRetry }: { expired: boolean; onRetry: () => void }) {
  const tp = useTranslations('payments');
  return (
    <Notice
      tone="destructive"
      role="alert"
      testId="window-error"
      action={
        !expired && (
          <Button type="button" variant="outline" size="sm" onClick={onRetry}>
            {tp('retry')}
          </Button>
        )
      }
    >
      {expired ? tp('effect.expired') : tp('loadError')}
    </Notice>
  );
}
