import { ResultToast } from '@/components/ResultToast';
import {
  ArchiveIcon,
  CheckIcon,
  LockIcon,
  PhoneIcon,
  StarIcon,
  TriangleAlertIcon,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { NavTabs } from '@/components/NavTabs';
import { Notice } from '@/components/Notice';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { displayName, otherName, scriptAttrs } from '../names';
import { formatPhone } from '../phone';
import type { DocumentGap, PersonNames } from '../types';

/**
 * Small display pieces of F-102 (design §3 conventions), usable from server and client
 * components: names with their own `lang`/`dir` and the fallback tag (AC-19, AC-35), phones and
 * matricules LTR, status / missing-information / read-only badges (icon + word).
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
          <Badge variant="outline" data-testid="name-fallback">
            {main.script === 'ar' ? t('name.onlyAr') : t('name.onlyFr')}
          </Badge>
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
    <a href={`tel:${phone}`} className="text-link">
      {text}
    </a>
  ) : (
    <span className="tabular-nums">{text}</span>
  );
}

/** Call button of a guardian: the number is the label. */
export function CallLink({ phone }: { phone?: string | null }) {
  const t = useTranslations('students');
  if (!phone) return null;
  return (
    <a href={`tel:${phone}`} className={buttonVariants({ variant: 'outline' })}>
      <PhoneIcon data-icon="inline-start" aria-hidden />
      <span className="sr-only">{t('common.call')} </span>
      <bdi dir="ltr" className="tabular-nums">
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
    <Badge variant="success" data-testid="badge-active">
      <CheckIcon data-icon="inline-start" />
      {t('status.ACTIVE')}
    </Badge>
  ) : (
    <Badge variant="outline" data-testid="badge-archived">
      <ArchiveIcon data-icon="inline-start" />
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
        <Badge key={gap} variant="warning">
          <TriangleAlertIcon data-icon="inline-start" aria-hidden />
          {t(`gap.${gap}`)}
        </Badge>
      ))}
    </span>
  );
}

export function ReadOnlyBadge() {
  const t = useTranslations('students');
  return (
    <Badge variant="outline" data-testid="badge-read-only">
      <LockIcon data-icon="inline-start" />
      {t('common.readOnly')}
    </Badge>
  );
}

export function PrimaryBadge() {
  const t = useTranslations('students');
  return (
    <Badge variant="secondary" data-testid="badge-primary">
      <StarIcon data-icon="inline-start" />
      {t('badge.primary')}
    </Badge>
  );
}

export function OtherEstablishmentBadge() {
  const t = useTranslations('students');
  return (
    <Badge variant="outline" data-testid="badge-other-establishment">
      {t('badge.otherEst')}
    </Badge>
  );
}

/** Success of the last action (`?done=`), in a toast. */
export function DoneStatus({ message }: { message?: string | null }) {
  if (!message) return null;
  return <ResultToast tone="success" text={message} testId="done-status" />;
}

/** Informational note (archived filter, family without active child). */
export function InfoNote({ children, testId }: { children: ReactNode; testId?: string }) {
  return <Notice testId={testId}>{children}</Notice>;
}

/** "Fiche / Frais / Historique" of a student or family record: links as tabs. */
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
  const labels = { file: fileLabel, fees: feesLabel, history: historyLabel };
  return (
    <NavTabs
      label={label}
      prefetch={false}
      tabs={(['file', 'fees', 'history'] as const).flatMap((key) =>
        labels[key]
          ? {
              href: key === 'file' ? fileHref : `${fileHref}?tab=${key}`,
              label: labels[key],
              testId: `tab-${key}`,
              current: current === key,
            }
          : [],
      )}
    />
  );
}
