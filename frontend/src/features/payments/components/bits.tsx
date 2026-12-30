import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { Notice } from '@/components/Notice';
import { PageBreadcrumb } from '@/components/PageBreadcrumb';
import { WarningCallout } from '@/components/WarningCallout';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Amount } from '@/features/fees/components/bits';
import { monthName } from '@/features/fees/plan';
import { Link } from '@/i18n/navigation';
import {
  amountText,
  dayText,
  familyName,
  firstName,
  isolate,
  type LineGroup,
  ltr,
  receiptNumber,
  studentNames,
} from '../format';
import type {
  AccountFamily,
  AccountStudent,
  InstallmentLabel,
  MoneyPerson,
  PaymentMeans,
  PaymentMeansStatus,
  PaymentStatus,
  ReceiptRef,
} from '../types';

/** Small pieces of the payment screens (F-105). A status is always a word, never only a colour. */

const STATUS_VARIANT = {
  CANCELLED: 'destructive',
  MEANS_REJECTED: 'destructive',
  MEANS_RETURNED: 'warning',
  TO_CASH: 'info',
  CASHED: 'success',
} as const satisfies Record<PaymentStatus, string>;

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const t = useTranslations('payments');
  return (
    <Badge variant={STATUS_VARIANT[status]} data-testid="payment-status" data-status={status}>
      {t(`status.${status}`)}
    </Badge>
  );
}

const MEANS_VARIANT = {
  RECEIVED: 'info',
  CLEARED: 'success',
  REJECTED: 'destructive',
  RETURNED: 'secondary',
} as const satisfies Record<PaymentMeansStatus, string>;

/** "Remis à la banque" is a date on a cheque that is still "received" (ADR-0026 point 4). */
export function MeansStatusBadge({
  status,
  depositedOn,
}: {
  status: PaymentMeansStatus;
  depositedOn?: string | null;
}) {
  const t = useTranslations('payments');
  const shown = status === 'RECEIVED' && depositedOn ? 'DEPOSITED' : status;
  return (
    <Badge variant={MEANS_VARIANT[status]} data-testid="means-status" data-status={shown}>
      {t(`meansStatus.${shown}`)}
    </Badge>
  );
}

const LABEL_VARIANT = {
  PAID: 'success',
  COVERED_BY_CHEQUE: 'info',
  COVERED_BY_BILL: 'info',
  COVERED_BY_BOTH: 'info',
  LATE: 'destructive',
  PARTIAL: 'warning',
  UPCOMING: 'secondary',
} as const satisfies Record<InstallmentLabel, string>;

/** AC-16. */
export function LabelBadge({ label }: { label: InstallmentLabel }) {
  const t = useTranslations('payments');
  return (
    <Badge variant={LABEL_VARIANT[label]} data-testid="installment-label">
      {t(`label.${label}`)}
    </Badge>
  );
}

/** "Famille Ben Salah", or the names of the students for a family of another school (AC-2). */
export function useFamilyText() {
  const ts = useTranslations('students');
  const locale = useLocale();
  return (family: AccountFamily): string => {
    const name = familyName(family, locale);
    return name ? ts('familyName', { name: isolate(name) }) : studentNames(family.students, locale);
  };
}

export function useStaffName() {
  const t = useTranslations('payments');
  return (person: MoneyPerson): string =>
    person.displayName ? isolate(person.displayName) : t('formerStaff');
}

/** "Chèque BIAT n° 1204582 du 05/11/2026". */
export function useMeansText() {
  const t = useTranslations('payments');
  return (m: Pick<PaymentMeans, 'method' | 'bank' | 'number' | 'date'>): string =>
    [
      t(`method.${m.method}`),
      m.bank && isolate(m.bank),
      m.number &&
        (m.method === 'TRANSFER'
          ? t('means.reference', { number: ltr(m.number) })
          : t('means.number', { number: ltr(m.number) })),
      m.date &&
        (m.method === 'BILL_OF_EXCHANGE'
          ? t('means.due', { date: dayText(m.date) })
          : t('means.dated', { date: dayText(m.date) })),
    ]
      .filter(Boolean)
      .join(' ');
}

/** First name of a student of the family, by id. */
export function useFirstNames(students: readonly AccountStudent[]) {
  const locale = useLocale();
  return (id: string): string => {
    const student = students.find((s) => s.id === id);
    return student ? firstName(student, locale) : '';
  };
}

export function ReceiptNumber({ receipt }: { receipt: ReceiptRef }) {
  return <span className="whitespace-nowrap tabular-nums">{receiptNumber(receipt)}</span>;
}

/** "Octobre · Meriem / Scolarité + Cantine · sur 280,000 … 212,000". */
export function GroupRow({
  group,
  name,
  withYear = false,
  struck = false,
  extra,
}: {
  group: LineGroup;
  /** First name of the child. */
  name: string;
  withYear?: boolean;
  /** The amount does not count any more. */
  struck?: boolean;
  /** Next to the title: the label after an action. */
  extra?: ReactNode;
}) {
  const t = useTranslations('payments');
  const locale = useLocale();
  const month = monthName(group.month, locale, withYear);
  const fees = group.fees.join(' + ');
  return (
    <li
      className="flex items-center justify-between gap-3 border-b py-2 last:border-0"
      data-testid="sharing-row"
    >
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="first-letter:uppercase">
            {name ? t('sharing.row', { month, student: name }) : month}
          </span>
          {extra}
        </span>
        <span className="block meta-line">
          {group.partOf ? t('sharing.partOf', { fees, amount: amountText(group.partOf) }) : fees}
        </span>
      </span>
      {struck ? (
        <s className="text-muted-foreground">
          <Amount value={group.amount} />
        </s>
      ) : (
        <strong className="font-medium">
          <Amount value={group.amount} />
        </strong>
      )}
    </li>
  );
}

export function DangerNote({
  children,
  testId,
  alert = false,
}: {
  children: ReactNode;
  testId?: string;
  alert?: boolean;
}) {
  return (
    <Notice tone="destructive" role={alert ? 'alert' : 'note'} testId={testId}>
      <p>{children}</p>
    </Notice>
  );
}

export const SUSPENDED_ID = 'suspended-reason';
/** Why the money buttons are disabled; one on a page, `aria-describedby` of the buttons. */
export function SuspendedReason() {
  const tCode = useTranslations('errors.codes');
  return (
    <p id={SUSPENDED_ID} data-testid={SUSPENDED_ID} className="text-sm text-muted-foreground">
      {tCode('organization.suspended')}
    </p>
  );
}

/** AC-51: the payment and its receipt work without the tax ID. The OWNER can fill it in. */
export function TaxIdWarning({ canOpen }: { canOpen: boolean }) {
  const t = useTranslations('payments');
  return (
    <WarningCallout
      testId="tax-id-missing"
      action={
        canOpen && (
          <Link
            href="/settings/organization"
            prefetch={false}
            className={buttonVariants({ variant: 'link' })}
          >
            {t('receipt.openSetting')}
          </Link>
        )
      }
    >
      {t('receipt.taxId')}
    </WarningCallout>
  );
}

/** A failed part of a page: its link loads it again, or `onRetry` what only the browser knows. */
export function LoadError({
  href,
  onRetry,
  expired = false,
  testId,
}: {
  href?: string;
  onRetry?: () => void;
  /** Trying again changes nothing. */
  expired?: boolean;
  testId: string;
}) {
  const t = useTranslations('payments');
  const look = { variant: 'outline', size: 'sm' } as const;
  return (
    <Notice
      tone="destructive"
      role="alert"
      testId={testId}
      action={
        !expired && (
          <>
            {onRetry && (
              <Button type="button" {...look} onClick={onRetry}>
                {t('retry')}
              </Button>
            )}
            {href && (
              <Link href={href} prefetch={false} className={buttonVariants(look)}>
                {t('retry')}
              </Link>
            )}
          </>
        )
      }
    >
      {expired ? t('effect.expired') : t('loadError')}
    </Notice>
  );
}

/** `children` is the page it leads to, `current` the title of this one. */
export function BackLink({
  href,
  current,
  children,
}: {
  href: string;
  current: ReactNode;
  children: ReactNode;
}) {
  return (
    <PageBreadcrumb parents={[{ href, label: children, prefetch: false }]} current={current} />
  );
}

export function Centered({
  title,
  description,
  children,
  testId,
  className,
}: {
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  testId: string;
  className?: string;
}) {
  return (
    <EmptyState
      testId={testId}
      title={<h2>{title}</h2>}
      description={description}
      action={children}
      className={className}
    />
  );
}
