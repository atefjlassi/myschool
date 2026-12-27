import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { WarningCallout } from '@/components/WarningCallout';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Amount } from '@/features/fees/components/bits';
import { monthName } from '@/features/fees/plan';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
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

const STATUS_COLOR = {
  CANCELLED: 'error',
  MEANS_REJECTED: 'error',
  MEANS_RETURNED: 'warning',
  TO_CASH: 'primary',
  CASHED: 'success',
} as const satisfies Record<PaymentStatus, string>;

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const t = useTranslations('payments');
  return (
    <Badge color={STATUS_COLOR[status]} size="sm" data-testid="payment-status" data-status={status}>
      {t(`status.${status}`)}
    </Badge>
  );
}

const MEANS_COLOR = {
  RECEIVED: 'primary',
  CLEARED: 'success',
  REJECTED: 'error',
  RETURNED: 'gray',
} as const satisfies Record<PaymentMeansStatus, string>;

export function MeansStatusBadge({ status }: { status: PaymentMeansStatus }) {
  const t = useTranslations('payments');
  return (
    <Badge color={MEANS_COLOR[status]} size="sm" data-testid="means-status" data-status={status}>
      {t(`meansStatus.${status}`)}
    </Badge>
  );
}

const LABEL_COLOR = {
  PAID: 'success',
  COVERED_BY_CHEQUE: 'primary',
  COVERED_BY_BILL: 'primary',
  COVERED_BY_BOTH: 'primary',
  LATE: 'error',
  PARTIAL: 'warning',
  UPCOMING: 'gray',
} as const satisfies Record<InstallmentLabel, string>;

/** AC-16. */
export function LabelBadge({ label }: { label: InstallmentLabel }) {
  const t = useTranslations('payments');
  return (
    <Badge color={LABEL_COLOR[label]} size="sm" data-testid="installment-label">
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
      className="flex items-center justify-between gap-3 border-b border-gray-100 py-1.5 last:border-0 dark:border-gray-800"
      data-testid="sharing-row"
    >
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-gray-800 first-letter:uppercase dark:text-white/90">
            {name ? t('sharing.row', { month, student: name }) : month}
          </span>
          {extra}
        </span>
        <span className="block meta-line">
          {group.partOf ? t('sharing.partOf', { fees, amount: amountText(group.partOf) }) : fees}
        </span>
      </span>
      {struck ? (
        <s className="text-gray-600">
          <Amount value={group.amount} />
        </s>
      ) : (
        <strong className="font-semibold text-gray-800 dark:text-white/90">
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
    <p
      role={alert ? 'alert' : 'note'}
      data-testid={testId}
      className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
    >
      {children}
    </p>
  );
}

export const SUSPENDED_ID = 'suspended-reason';
/** Why the money buttons are disabled; one on a page, `aria-describedby` of the buttons. */
export function SuspendedReason() {
  const tCode = useTranslations('errors.codes');
  return (
    <p
      id={SUSPENDED_ID}
      data-testid={SUSPENDED_ID}
      className="text-sm text-gray-600 dark:text-gray-400"
    >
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
            className={buttonVariants({ variant: 'link', className: 'max-md:min-h-11' })}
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
  const look = { variant: 'outline', size: 'sm', className: 'max-md:h-11' } as const;
  return (
    <div
      role="alert"
      data-testid={testId}
      className="m-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400"
    >
      {expired ? t('effect.expired') : t('loadError')}
      {!expired && onRetry && (
        <Button type="button" {...look} onClick={onRetry}>
          {t('retry')}
        </Button>
      )}
      {!expired && href && (
        <Link href={href} prefetch={false} className={buttonVariants(look)}>
          {t('retry')}
        </Link>
      )}
    </div>
  );
}

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      prefetch={false}
      className="inline-flex items-center gap-1 self-start text-sm text-gray-600 hover:text-brand-600 max-md:min-h-11 dark:text-gray-400"
    >
      <span aria-hidden className="rtl:rotate-180">
        ‹
      </span>
      {children}
    </Link>
  );
}

export const panel =
  'min-w-0 rounded-2xl border border-gray-200 bg-white shadow-theme-xs dark:border-gray-800 dark:bg-white/3';

export function Centered({
  title,
  children,
  testId,
  className,
}: {
  title: string;
  children?: ReactNode;
  testId: string;
  className?: string;
}) {
  return (
    <div
      data-testid={testId}
      className={cn('flex flex-col items-center gap-3 px-5 py-10 text-center', className)}
    >
      <h2 className="text-base font-semibold text-gray-800 dark:text-white/90">{title}</h2>
      {children}
    </div>
  );
}
