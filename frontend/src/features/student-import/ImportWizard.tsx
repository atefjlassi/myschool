'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { PageHeader } from '@/components/PageHeader';
import { PageTitle } from '@/components/PageTitle';
import { draftKey, useFormDraft } from '@/components/use-form-draft';
import { useRouter } from '@/i18n/navigation';
import { ImportFileStep } from './ImportFileStep';
import { ImportReview } from './ImportReview';
import { ImportSteps } from './ImportSteps';
import type { Draft } from './model';

const NONE: { draft: Draft | null } = { draft: null };

/**
 * File, then check (F-109, ADR-0016). The rows are a draft of this browser tab only, as the
 * registration form: per user and organization, cleared on save and logout.
 */
export function ImportWizard({
  tenantId,
  establishments,
  history,
}: {
  tenantId: string;
  establishments: Array<{ id: string; label: string }>;
  /** Earlier imports, under the file step. */
  history: ReactNode;
}) {
  const t = useTranslations('import');
  const router = useRouter();
  const [{ draft }, setDraft, clear] = useFormDraft(draftKey(tenantId, 'student-import'), NONE);
  const place = establishments.find((e) => e.id === draft?.establishmentId)?.label;
  // The rights may have changed since the draft was made.
  const current = draft && place ? draft : null;
  return (
    <div className="flex flex-col gap-6" data-testid="import-wizard">
      <PageHeader>
        <div className="flex min-w-0 flex-col gap-3">
          <PageTitle testId="import-title">
            {current ? t('review.title') : t('file.title')}
          </PageTitle>
          {current && (
            <p className="flex flex-wrap gap-x-5 gap-y-1 text-muted-foreground">
              <bdi className="font-medium text-foreground">{current.fileName}</bdi>
              <span>{place}</span>
              <span>{t('review.nothingSaved')}</span>
            </p>
          )}
        </div>
      </PageHeader>
      <ImportSteps current={current ? 'check' : 'file'} />
      {current ? (
        <ImportReview
          draft={current}
          onChange={(update) => setDraft((s) => (s.draft ? { draft: update(s.draft) } : s))}
          onBack={clear}
          onSaved={(id) => {
            clear();
            router.push(`/students/import?establishment=${current.establishmentId}&report=${id}`);
          }}
        />
      ) : (
        <>
          <ImportFileStep
            establishments={establishments}
            onRead={(next) => setDraft({ draft: next })}
          />
          {history}
        </>
      )}
    </div>
  );
}
