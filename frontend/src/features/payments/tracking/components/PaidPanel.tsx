'use client';

import { PrinterIcon, Undo2Icon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode } from 'react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Amount } from '@/features/fees/components/bits';
import { monthName } from '@/features/fees/plan';
import { byMonth, monthOf } from '@/features/fees/student';
import { ActionErrorMessage } from '@/features/platform/ActionErrorMessage';
import { Link } from '@/i18n/navigation';
import { sumAmounts } from '@/lib/money';
import { useFirstNames, useMeansText, useStaffName } from '../../components/bits';
import { useOpenReceipt } from '../../components/ReceiptButtons';
import { dayText, receiptNumber, severalYears } from '../../format';
import { paymentHref } from '../../links';
import type { AccountStudent, GridPayment, PaymentLine } from '../../types';
import { useMoneyAction } from '../../use-money-action';
import { Body, LineItem, type WindowActions, type WindowResult } from './MonthWindow';

export type PanelProps = {
  tenantId: string;
  establishmentId: string;
  yearLabel: string;
  payment: GridPayment;
  students: readonly AccountStudent[];
  today: string;
  readOnly: boolean;
  /** When the month has several payments. */
  list: ReactNode;
  /** To what is left to pay. */
  onBack?: () => void;
  onPending: (pending: boolean) => void;
  /** Somebody changed this payment: read it again. */
  onStale: () => void;
  onClose: () => void;
  onDone: (result: WindowResult) => void;
};

/** With the credit used later. */
export const linesOf = (p: GridPayment): PaymentLine[] => [
  ...p.means.lines,
  ...p.means.creditUses.flatMap((u) => u.lines),
];

/** What a means pays, by month and child: also outside this box (AC-51). */
export function Covers({
  payment,
  students,
  title,
}: {
  payment: GridPayment;
  students: readonly AccountStudent[];
  title: string;
}) {
  const t = useTranslations('tracking');
  const locale = useLocale();
  const lines = linesOf(payment);
  const named = useFirstNames([
    ...students,
    ...lines.flatMap((l) => (l.student ? [l.student] : [])),
  ]);
  const withYear = severalYears(lines);
  const groups = new Map<string, PaymentLine[]>();
  for (const l of lines) {
    const key = `${monthOf(l)}/${l.student?.id ?? ''}`;
    groups.set(key, [...(groups.get(key) ?? []), l]);
  }
  return (
    <section className="flex flex-col gap-0.5" data-testid="window-covers">
      <h3 className="font-semibold">{title}</h3>
      {groups.size === 0 && <p className="text-muted-foreground">{t('window.nothingHere')}</p>}
      <ul>
        {[...groups]
          .map(([key, items]) => [...key.split('/'), items] as [string, string, PaymentLine[]])
          .sort(([a], [b]) => byMonth(a, b))
          .map(([month, student, items]) => (
            <LineItem
              key={`${month}/${student}`}
              label={[monthName(month, locale, withYear), named(student)]
                .filter(Boolean)
                .join(' · ')}
              amount={sumAmounts(items.map((l) => l.amount))}
            />
          ))}
      </ul>
      {!payment.onlyThisMonth && groups.size > 1 && (
        <p className="text-sm text-muted-foreground">{t('window.others')}</p>
      )}
    </section>
  );
}

/** Buttons on every payment of a box. */
export function PrintButton({
  establishmentId,
  payment,
}: {
  establishmentId: string;
  payment: GridPayment;
}) {
  const t = useTranslations('tracking');
  const locale = useLocale();
  // The page of the receipt knows whether the school has an Arabic name.
  const open = useOpenReceipt({ establishmentId, paymentId: payment.paymentId }, false);
  return (
    <Button
      type="button"
      variant="outline"
      onClick={() => open(locale === 'ar' ? 'ar' : 'fr')}
      data-testid="window-print"
    >
      <PrinterIcon data-icon="inline-start" />
      {t('toast.print')}
    </Button>
  );
}

export function PaymentLink({
  establishmentId,
  payment,
}: {
  establishmentId: string;
  payment: GridPayment;
}) {
  const t = useTranslations('tracking');
  return (
    <Link
      href={paymentHref({ establishmentId, paymentId: payment.paymentId })}
      prefetch={false}
      className={buttonVariants({ variant: 'link', className: 'self-start px-0' })}
      data-testid="window-open-payment"
    >
      {t('window.openPayment')}
    </Link>
  );
}

/**
 * A month paid in cash or by transfer (AC-51 to AC-53). "Non payé" cancels at once what pays this month
 * only; for the rest the window first shows everything. After 10 minutes, or once the receipt was
 * opened, only OWNER and DIRECTOR can do it.
 */
export function PaidPanel({
  tenantId,
  establishmentId,
  payment: p,
  students,
  readOnly,
  list,
  actions,
  onBack,
  onPending,
  onStale,
  onClose,
  onDone,
  onCancelAll,
}: PanelProps & {
  actions: Pick<WindowActions, 'undo' | 'cancel'>;
  onCancelAll: () => void;
}) {
  const t = useTranslations('tracking');
  const meansText = useMeansText();
  const staffName = useStaffName();
  const { pending, failure, run } = useMoneyAction();
  const own = !!p.undoUntil;
  const canBack = !readOnly && (own || p.canCancel);

  function back() {
    if (!own && !p.onlyThisMonth) return onCancelAll();
    const input = {
      tenantId,
      establishmentId,
      paymentId: p.paymentId,
      version: p.paymentVersion,
      reason: t('window.typo'),
    };
    onPending(true);
    run(
      async () => {
        const undone = await (own ? actions.undo(input) : actions.cancel(input));
        // The 10 minutes ended while the window was open: OWNER and DIRECTOR keep their own right.
        return own && p.canCancel && !undone.ok && undone.code === 'payment.undoNotAllowed'
          ? actions.cancel(input)
          : undone;
      },
      {
        onSuccess: () => {
          onPending(false);
          onDone({ text: t('toast.undone') });
        },
        onFailure: ({ code }) => {
          onPending(false);
          if (code === 'resource.conflict') onStale();
        },
      },
    );
  }

  const facts: Array<[string, ReactNode]> = [
    [t('window.receipt'), receiptNumber(p.receipt)],
    [t('window.day'), dayText(p.paymentDate)],
    [t('window.means'), meansText(p.means)],
    [t('window.by'), staffName(p.recordedBy)],
  ];
  return (
    <Body
      footer={
        <>
          {canBack && (
            <Button
              type="button"
              variant="destructive"
              className="me-auto"
              disabled={pending}
              onClick={back}
              data-testid="window-unpaid"
            >
              <Undo2Icon data-icon="inline-start" className="rtl:-scale-x-100" />
              {pending ? t('window.saving') : t('window.back')}
            </Button>
          )}
          {!readOnly && <PrintButton establishmentId={establishmentId} payment={p} />}
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={onBack ?? onClose}
            data-testid="window-close"
          >
            {t('window.close')}
          </Button>
        </>
      }
    >
      {failure?.code && (
        <ActionErrorMessage code={failure.code} trigger={failure} testId="window-failure" inPage />
      )}
      {list}
      <dl className="flex flex-col" data-testid="window-paid">
        {facts.map(([label, value]) => (
          <div key={label} className="flex flex-wrap justify-between gap-x-3 py-1.5">
            <dt className="text-muted-foreground">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-3 border-t py-1.5 font-semibold">
          <dt>{t('window.total')}</dt>
          <dd>
            <Amount value={p.means.amount} />
          </dd>
        </div>
      </dl>
      <Covers payment={p} students={students} title={t('window.covers')} />
      <PaymentLink establishmentId={establishmentId} payment={p} />
      {!canBack && !readOnly && (
        <p className="text-sm text-muted-foreground" data-testid="window-ask-director">
          {t('window.askDirector')}
        </p>
      )}
    </Body>
  );
}
