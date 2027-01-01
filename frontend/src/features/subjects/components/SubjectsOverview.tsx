'use client';

import { ListChecksIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { Notice } from '@/components/Notice';
import { ResultToast } from '@/components/ResultToast';
import { Section } from '@/components/Section';
import { Button, buttonVariants } from '@/components/ui/button';
import { useHydrated } from '@/components/use-hydrated';
import { LevelDisc } from '@/features/enrollment/components/LevelDisc';
import { label } from '@/features/setup/catalog-label';
import { RetryButton } from '@/features/teaching/components/RetryButton';
import { Link, useRouter } from '@/i18n/navigation';
import type { fillUsualSubjects } from '../actions';
import { showCoefficient } from '../coefficient';
import type { SubjectsPage } from '../data';
import { levelSubjectsHref } from '../hrefs';
import type { LevelSubjectSummary, ReadOnly, YearPath } from '../types';
import { StateBadge } from './bits';
import { FillDialog } from './FillDialog';

const CYCLES = ['PRIMARY', 'PREPARATORY', 'SECONDARY'] as const;

/** "Matières" of a school (F-201 AC-1 to AC-3): the state of each level of the year. */
export function SubjectsOverview({
  tenantId,
  path,
  data,
  readOnly,
  fill,
}: {
  tenantId: string;
  path: YearPath;
  /** `null`: failed to load. */
  data: SubjectsPage | null;
  readOnly: ReadOnly;
  fill: typeof fillUsualSubjects;
}) {
  const t = useTranslations('subjects');
  const router = useRouter();
  const hydrated = useHydrated();
  /** `all`, or the level the window is opened from. */
  const [filling, setFilling] = useState<'all' | (string & {}) | null>(null);
  const [done, setDone] = useState<{ n: number } | null>(null);

  if (!data) {
    return (
      <Notice tone="destructive" role="alert" testId="subjects-error" action={<RetryButton />}>
        {t('loadError')}
      </Notice>
    );
  }
  const { levels } = data.overview;
  if (levels.length === 0) {
    return (
      <EmptyState testId="subjects-no-level" title={t('noLevel')} description={t('noLevelHelp')} />
    );
  }
  const canFill = !readOnly && data.usual.length > 0;
  const nothingYet = levels.every((l) => l.state === 'EMPTY');
  const fillButton = canFill && (
    <Button
      disabled={!hydrated}
      onClick={() => setFilling('all')}
      className="max-md:min-h-11"
      data-testid="subjects-fill"
    >
      <ListChecksIcon data-icon="inline-start" aria-hidden />
      {t('fill.open')}
    </Button>
  );
  return (
    <div className="flex flex-col gap-8" data-testid="subjects-overview">
      {readOnly && (
        <Notice
          tone={readOnly === 'suspended' ? 'warning' : 'info'}
          role="note"
          testId="subjects-read-only"
        >
          {t(`readOnly.${readOnly}`)}
        </Notice>
      )}
      {!readOnly &&
        (nothingYet ? (
          <div className="flex flex-col items-start gap-3 rounded-xl bg-card p-6 ring-1 ring-border">
            <h2 className="font-heading text-xl leading-snug font-semibold">{t('first.title')}</h2>
            <p className="max-w-prose text-muted-foreground">{t('first.text')}</p>
            {fillButton}
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
            <p className="min-w-0 flex-1 basis-72 text-muted-foreground">{t('intro')}</p>
            {fillButton}
          </div>
        ))}
      {CYCLES.map((cycle) => {
        const ofCycle = levels.filter((l) => l.cycle === cycle);
        return (
          ofCycle.length > 0 && (
            <Section key={cycle} title={t(`cycle.${cycle}`)} testId={`subjects-${cycle}`}>
              <ul className="divide-y overflow-hidden rounded-xl border bg-card">
                {ofCycle.map((line) => (
                  <LevelLine
                    key={line.level.id}
                    line={line}
                    href={levelSubjectsHref(
                      path.establishmentId,
                      line.level.id,
                      path.academicYearId,
                    )}
                    onFill={
                      canFill && data.usual.some((u) => u.level.id === line.level.id)
                        ? () => setFilling(line.level.id)
                        : null
                    }
                  />
                ))}
              </ul>
            </Section>
          )
        );
      })}
      {filling && (
        <FillDialog
          tenantId={tenantId}
          path={path}
          usual={data.usual}
          first={filling === 'all' ? null : filling}
          fill={fill}
          onDone={(n) => {
            setFilling(null);
            setDone({ n });
            router.refresh();
          }}
          onClose={() => setFilling(null)}
        />
      )}
      {done && (
        <ResultToast
          tone="success"
          text={t('fill.done', { n: done.n })}
          trigger={done}
          testId="subjects-filled"
        />
      )}
    </div>
  );
}

function LevelLine({
  line,
  href,
  onFill,
}: {
  line: LevelSubjectSummary;
  href: string;
  onFill: (() => void) | null;
}) {
  const t = useTranslations('subjects');
  const locale = useLocale();
  const hydrated = useHydrated();
  const { level } = line;
  const name = label(level, locale);
  return (
    <li
      className="flex flex-wrap items-center gap-x-3.5 gap-y-2.5 px-4 py-3"
      data-testid="subjects-level"
      data-code={level.shortCode}
    >
      <LevelDisc level={level.shortCode} className="size-10">
        {level.shortCode}
      </LevelDisc>
      <span className="flex min-w-0 flex-1 basis-56 flex-col">
        <span className="font-semibold">{name}</span>
        <span className="text-muted-foreground">
          {line.subjectCount === 0
            ? t('noSubject')
            : line.state === 'COMPLETE'
              ? t('countAndTotal', {
                  n: line.subjectCount,
                  total: showCoefficient(line.coefficientTotal),
                })
              : t('count', { n: line.subjectCount })}
        </span>
      </span>
      <span className="flex items-center justify-between gap-4 max-sm:w-full">
        <StateBadge state={line.state} missing={line.missingCoefficients} />
        {line.state === 'EMPTY' && onFill ? (
          <Button
            variant="outline"
            className="min-w-20 max-md:min-h-11"
            disabled={!hydrated}
            onClick={onFill}
            aria-label={t('fillOne', { name })}
            data-testid="level-fill"
          >
            {t('fillShort')}
          </Button>
        ) : (
          <Link
            href={href}
            className={buttonVariants({
              variant: 'outline',
              className: 'min-w-20 max-md:min-h-11',
            })}
            aria-label={t('openOne', { name })}
            data-testid="level-open"
          >
            {t('open')}
          </Link>
        )}
      </span>
    </li>
  );
}
