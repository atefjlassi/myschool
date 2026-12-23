import {
  ArchiveIcon,
  CheckCircle2Icon,
  CheckIcon,
  LockIcon,
  PhoneIcon,
  StarIcon,
  TriangleAlertIcon,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { displayName, otherName, scriptAttrs } from '../names';
import { formatPhone } from '../phone';
import type { DocumentGap, PersonNames } from '../types';

/**
 * Small display pieces of F-102 (design §3 conventions), usable from server and client
 * components: names with their own `lang`/`dir` and the fallback tag (AC-19, AC-35), phones and
 * matricules LTR, status / missing-information / read-only badges (icon + word, ADR-0012).
 */
export function PersonName({
  names,
  order = 'list',
  withOther = false,
  context = 'body',
  className,
  testId,
}: {
  names: PersonNames;
  order?: 'list' | 'natural';
  withOther?: boolean;
  /** `table`: the other-script line is ≥ 14px for Arabic; `body` (cards, lists): ≥ 15px. */
  context?: 'table' | 'body';
  className?: string;
  testId?: string;
}) {
  const locale = useLocale();
  const t = useTranslations('students');
  const main = displayName(names, locale, order);
  const other = withOther ? otherName(names, locale, order) : null;
  return (
    <span className={cn('inline-flex flex-col', className)}>
      <span className="inline-flex flex-wrap items-center gap-1.5">
        <span
          {...scriptAttrs(main.script)}
          className={cn(context === 'body' && 'ar-text')}
          data-testid={testId}
        >
          {main.text}
        </span>
        {main.fallback && (
          <span
            data-testid="name-fallback"
            className="rounded border border-gray-300 px-1 text-xs font-normal text-gray-600 dark:border-gray-600 dark:text-gray-400"
          >
            {main.script === 'ar' ? t('name.onlyAr') : t('name.onlyFr')}
          </span>
        )}
      </span>
      {other && (
        // Start-aligned line, isolated run: an Arabic name sits under the start of the French one.
        <span
          lang={other.script}
          className={cn('text-start', context === 'table' ? 'meta-line' : 'meta-line-lg')}
          data-testid="name-other"
        >
          <bdi {...scriptAttrs(other.script)}>{other.text}</bdi>
        </span>
      )}
    </span>
  );
}

/** Phone shown LTR (`+216 98 123 456`), optionally as a `tel:` link. */
export function PhoneText({ phone, link = false }: { phone?: string | null; link?: boolean }) {
  if (!phone) return null;
  const text = <bdi dir="ltr">{formatPhone(phone)}</bdi>;
  return link ? (
    <a href={`tel:${phone}`} className="text-brand-600 hover:underline dark:text-brand-400">
      {text}
    </a>
  ) : (
    <span className="tabular-nums">{text}</span>
  );
}

/** Call button of a guardian: the number is the label, 44px high for phones. */
export function CallLink({ phone }: { phone?: string | null }) {
  const t = useTranslations('students');
  if (!phone) return null;
  return (
    <a
      href={`tel:${phone}`}
      className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-brand-50 px-3.5 text-sm font-medium text-brand-600 outline-none hover:bg-brand-100 focus-visible:shadow-focus-ring dark:bg-brand-500/12 dark:text-brand-400"
    >
      <PhoneIcon aria-hidden className="size-4 shrink-0" />
      <span className="sr-only">{t('common.call')} </span>
      <bdi dir="ltr" className="whitespace-nowrap tabular-nums">
        {formatPhone(phone)}
      </bdi>
    </a>
  );
}

export function MatriculeText({ value, testId }: { value?: string | null; testId?: string }) {
  if (!value) return null;
  return (
    <bdi dir="ltr" className="tabular-nums" data-testid={testId}>
      {value}
    </bdi>
  );
}

export function StatusBadge({ status }: { status: 'ACTIVE' | 'ARCHIVED' }) {
  const t = useTranslations('students');
  return status === 'ACTIVE' ? (
    <Badge color="success" size="sm" data-testid="badge-active">
      <CheckIcon className="size-3.5" />
      {t('status.ACTIVE')}
    </Badge>
  ) : (
    <Badge color="light" size="sm" data-testid="badge-archived">
      <ArchiveIcon className="size-3.5" />
      {t('status.ARCHIVED')}
    </Badge>
  );
}

/** What a record lacks for official documents (AC-6), one badge per missing item. */
export function GapBadges({ gaps }: { gaps: readonly DocumentGap[] }) {
  const t = useTranslations('students');
  if (gaps.length === 0) return null;
  return (
    <span className="mt-1 flex flex-wrap gap-1.5" data-testid="badge-incomplete">
      {gaps.map((gap) => (
        <Badge key={gap} color="warning" size="sm">
          <TriangleAlertIcon className="size-3.5" aria-hidden />
          {t(`gap.${gap}`)}
        </Badge>
      ))}
    </span>
  );
}

export function ReadOnlyBadge() {
  const t = useTranslations('students');
  return (
    <Badge color="light" size="sm" data-testid="badge-read-only">
      <LockIcon className="size-3.5" />
      {t('common.readOnly')}
    </Badge>
  );
}

export function PrimaryBadge() {
  const t = useTranslations('students');
  return (
    <Badge color="primary" size="sm" data-testid="badge-primary">
      <StarIcon className="size-3.5" />
      {t('badge.primary')}
    </Badge>
  );
}

export function OtherEstablishmentBadge() {
  const t = useTranslations('students');
  return (
    <Badge color="light" size="sm" data-testid="badge-other-establishment">
      {t('badge.otherEst')}
    </Badge>
  );
}

/** Green status after an action (`?done=`), announced politely. */
export function DoneStatus({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <p
      role="status"
      data-testid="done-status"
      className="flex items-center gap-2 rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-800 dark:border-green-500/30 dark:bg-green-500/10 dark:text-green-300"
    >
      <CheckCircle2Icon className="size-4 shrink-0" />
      {message}
    </p>
  );
}

/** Gray informational note (archived filter, family without active child). */
export function InfoNote({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <p
      data-testid={testId}
      className="rounded-xl border border-gray-200 bg-gray-50 p-3 text-sm text-gray-700 dark:border-gray-800 dark:bg-white/3 dark:text-gray-300"
    >
      {children}
    </p>
  );
}

/** Card with a title, as the design's detail columns. */
export function Card({
  title,
  actions,
  children,
  testId,
}: {
  title?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <section
      data-testid={testId}
      className="flex min-w-0 flex-col gap-4 rounded-2xl border border-gray-200 bg-white p-4 shadow-theme-xs sm:p-5 dark:border-gray-800 dark:bg-white/3"
    >
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {title && (
            <h2 className="text-base font-semibold text-gray-800 dark:text-white/90">{title}</h2>
          )}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

/**
 * "Fiche / Frais / Historique" of a student or family record: links as tabs. The current one has
 * `aria-current="page"` and is marked by a 2px underline and weight, not by colour alone.
 */
export function RecordTabs({
  label,
  current,
  fileHref,
  fileLabel,
  feesLabel,
  historyLabel,
}: {
  label: string;
  current: 'file' | 'fees' | 'history';
  fileHref: string;
  fileLabel: string;
  /** "Frais" (F-104), students only. */
  feesLabel?: string;
  /** Without it, the user may not read the history. */
  historyLabel?: string;
}) {
  const tabs = [
    ['file', fileLabel],
    ['fees', feesLabel],
    ['history', historyLabel],
  ] as const;
  return (
    <nav aria-label={label} className="border-b border-gray-200 dark:border-gray-800">
      <ul className="flex gap-1">
        {tabs.map(
          ([k, text]) =>
            text && (
              <li key={k}>
                <Link
                  href={k === 'file' ? fileHref : `${fileHref}?tab=${k}`}
                  prefetch={false}
                  aria-current={current === k ? 'page' : undefined}
                  data-testid={`tab-${k}`}
                  className={cn(
                    '-mb-px flex items-center border-b-2 px-3 py-2 text-sm max-md:min-h-11',
                    current === k
                      ? 'border-brand-500 font-semibold text-brand-600 dark:text-brand-400'
                      : 'border-transparent text-gray-600 hover:border-gray-300 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200',
                  )}
                >
                  {text}
                </Link>
              </li>
            ),
        )}
      </ul>
    </nav>
  );
}
