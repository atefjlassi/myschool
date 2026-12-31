'use client';

import { CheckIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { PageBreadcrumb } from '@/components/PageBreadcrumb';
import { PageTitle } from '@/components/PageTitle';
import { draftKey, useFormDraft } from '@/components/use-form-draft';
import { planHref } from '@/features/fees/plan';
import { cn } from '@/lib/utils';
import type { saveOpeningBalances } from '../actions';
import type { Draft } from '../draft';
import { openingBalancesHref } from '../links';
import { FileCheck } from './FileCheck';
import { type FileReport, FileSaved } from './FileSaved';
import { FileStep } from './FileStep';

const NONE: { draft: Draft | null } = { draft: null };
const STEPS = ['file', 'check', 'saved'] as const;
type Step = (typeof STEPS)[number];

/**
 * The Excel file of the opening balances (F-110 AC-23 to AC-32): fill in, check, saved. The lines are a draft
 * of this browser tab only (ADR-0016): removed once saved, and at sign out.
 */
export function FileWizard({
  tenantId,
  establishmentId,
  academicYearId,
  yearStart,
  firstMonth,
  classes,
  isOwner,
  action,
}: {
  tenantId: string;
  establishmentId: string;
  academicYearId: string;
  /** First month of the school year. */
  yearStart: string;
  firstMonth: string;
  classes: ReadonlyArray<{ id: string; name: string }>;
  /** Only the OWNER sees totals (AC-22). */
  isOwner: boolean;
  action: typeof saveOpeningBalances;
}) {
  const t = useTranslations('openingBalances');
  const [{ draft }, setDraft, clear] = useFormDraft(
    draftKey(tenantId, 'opening-balances', establishmentId),
    NONE,
  );
  const [report, setReport] = useState<FileReport | null>(null);
  // Made for another first month billed, or left there before a change of the prices.
  const current = draft && draft.firstMonth === firstMonth ? draft : null;
  const step: Step = report ? 'saved' : current ? 'check' : 'file';
  return (
    <div className="flex flex-col gap-6" data-testid="opening-file-page" data-step={step}>
      <PageBreadcrumb
        parents={[
          { href: planHref({ establishmentId, academicYearId }), label: t('plans') },
          { href: openingBalancesHref(establishmentId), label: t('title'), testId: 'opening-back' },
        ]}
        current={t('file.crumb')}
      />
      <PageTitle testId="opening-file-title" focusKey={step}>
        {t(`file.title.${step}`)}
      </PageTitle>
      <Steps current={step} />
      {report ? (
        <FileSaved establishmentId={establishmentId} report={report} isOwner={isOwner} />
      ) : current ? (
        <FileCheck
          tenantId={tenantId}
          draft={current}
          isOwner={isOwner}
          action={action}
          onChange={(update) => setDraft((s) => (s.draft ? { draft: update(s.draft) } : s))}
          onBack={clear}
          onSaved={(done) => {
            setReport(done);
            clear();
          }}
        />
      ) : (
        <FileStep
          establishmentId={establishmentId}
          yearStart={yearStart}
          firstMonth={firstMonth}
          classes={classes}
          onRead={(next) => setDraft({ draft: next })}
        />
      )}
    </div>
  );
}

function Steps({ current }: { current: Step }) {
  const t = useTranslations('openingBalances');
  const at = STEPS.indexOf(current);
  return (
    <ol
      className="flex flex-wrap items-center gap-x-6 gap-y-2"
      aria-label={t('file.steps')}
      data-testid="opening-steps"
    >
      {STEPS.map((step, i) => (
        <li
          key={step}
          aria-current={i === at ? 'step' : undefined}
          className="flex items-center gap-2 text-muted-foreground aria-[current=step]:font-medium aria-[current=step]:text-foreground"
        >
          <span
            aria-hidden
            className={cn(
              'flex size-6 shrink-0 items-center justify-center rounded-full border text-xs tabular-nums',
              i < at && 'border-success text-success',
              i === at && 'border-primary bg-primary text-primary-foreground',
            )}
          >
            {i < at ? <CheckIcon className="size-3.5" /> : i + 1}
          </span>
          {t(`file.step.${step}`)}
        </li>
      ))}
    </ol>
  );
}
