import {
  ArchiveIcon,
  CheckCircle2Icon,
  CheckIcon,
  LockIcon,
  StarIcon,
  TriangleAlertIcon,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { displayName, otherName, scriptAttrs } from '../names';
import { formatPhone } from '../phone';
import type { PersonNames } from '../types';

/**
 * Small display pieces of F-102 (design §3 conventions), usable from server and client
 * components: names with their own `lang`/`dir` and the fallback tag (AC-19, AC-35), phones and
 * matricules LTR, status / incomplete / read-only badges (icon + word, ADR-0012).
 */
export function PersonName({
  names,
  order = 'list',
  withOther = false,
  className,
  testId,
}: {
  names: PersonNames;
  order?: 'list' | 'natural';
  withOther?: boolean;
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
        <span {...scriptAttrs(main.script)} data-testid={testId}>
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
        <span
          {...scriptAttrs(other.script)}
          className="text-start text-xs font-normal text-gray-500 dark:text-gray-400"
        >
          {other.text}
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

export function IncompleteBadge() {
  const t = useTranslations('students');
  return (
    <Badge color="warning" size="sm" data-testid="badge-incomplete">
      <TriangleAlertIcon className="size-3.5" aria-hidden />
      <span aria-hidden>{t('badge.incomplete')}</span>
      <span className="sr-only">{t('badge.incompleteSr')}</span>
    </Badge>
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
