'use client';

import { useTranslations } from 'next-intl';
import { Notice } from '@/components/Notice';
import { Section } from '@/components/Section';
import { buttonVariants } from '@/components/ui/button';
import { amountText } from '@/features/payments/format';
import { MatriculeText } from '@/features/students/components/bits';
import { Link } from '@/i18n/navigation';
import type { Line, Problem } from '../draft';
import { openingBalancesHref } from '../links';
import { FileFigures } from './FileFigures';

/** Kept in the memory of the page only: it holds names. */
export type FileReport = {
  saved: number;
  owed: string[];
  ahead: string[];
  upToDate: number;
  left: Array<{
    number: number;
    name: string;
    matricule: string;
    /** `KEPT`: the balance saved before stays. */
    why: Problem | 'KEPT' | 'LEFT';
    known: boolean;
    current: Line['current'] | null;
  }>;
};

/** Third step: what was saved, who was left out and what to do for them, and what comes next. */
export function FileSaved({
  establishmentId,
  report,
  isOwner,
}: {
  establishmentId: string;
  report: FileReport;
  isOwner: boolean;
}) {
  const t = useTranslations('openingBalances');
  return (
    <div className="flex flex-col gap-8" data-testid="opening-file-saved">
      <Notice tone="success" role="status" title={t('done.title', { n: report.saved })}>
        {t('done.body')}
      </Notice>
      <FileFigures
        owed={report.owed}
        ahead={report.ahead}
        upToDate={report.upToDate}
        isOwner={isOwner}
      />
      {report.left.length > 0 && (
        <Section title={t('done.left', { n: report.left.length })} testId="opening-left-out">
          <ul className="divide-y border-y">
            {report.left.map((l) => (
              <li
                key={l.number}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3"
                data-testid="opening-left-line"
              >
                <span className="flex min-w-0 flex-1 basis-56 flex-col">
                  <strong className="font-medium">
                    <bdi>{l.name}</bdi>
                  </strong>
                  <span className="text-sm text-muted-foreground">
                    <MatriculeText value={l.matricule || '?'} />
                  </span>
                </span>
                <span className="flex-1 basis-64">
                  {l.why === 'KEPT' && l.current
                    ? t('done.why.KEPT', {
                        kind: t(`kind.${l.current.kind}`),
                        amount: amountText(l.current.amount),
                      })
                    : t(`done.why.${l.why === 'KEPT' ? 'LEFT' : l.why}`)}
                </span>
                <Link
                  href={
                    l.known
                      ? openingBalancesHref(establishmentId)
                      : `/students?q=${encodeURIComponent(l.name)}`
                  }
                  prefetch={false}
                  className={buttonVariants({ variant: 'outline', size: 'sm' })}
                >
                  {t(l.known ? 'done.byHand' : 'done.find')}
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Section title={t('done.next')}>
        <p>{t('done.cheques')}</p>
        <div className="flex flex-wrap gap-2 max-sm:*:w-full">
          <Link
            href={`/payments?establishment=${establishmentId}`}
            className={buttonVariants()}
            data-testid="opening-go-payments"
          >
            {t('done.payments')}
          </Link>
          <Link
            href={openingBalancesHref(establishmentId)}
            className={buttonVariants({ variant: 'outline' })}
            data-testid="opening-go-page"
          >
            {t('title')}
          </Link>
        </div>
      </Section>
    </div>
  );
}
