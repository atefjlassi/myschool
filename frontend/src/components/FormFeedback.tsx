'use client';

import { useTranslations } from 'next-intl';
import { ResultToast } from '@/components/ResultToast';
import { ActionErrorMessage } from '@/features/platform/ActionErrorMessage';

/** The failure shape of Server Actions (`errors.codes.*` code and field errors by API path). */
export type FeedbackFailure = { code?: string; fieldErrors?: Record<string, string> };

/**
 * Result of a save, in a toast: the translated error code, a hint when inputs carry field errors (their
 * messages stay next to them), or "saved".
 */
export function FormFeedback({
  failure,
  saved = false,
  testId = 'form',
}: {
  failure: FeedbackFailure | null;
  saved?: boolean;
  testId?: string;
}) {
  const t = useTranslations('setup');
  const hasFields = !!failure?.fieldErrors && Object.keys(failure.fieldErrors).length > 0;
  return (
    <>
      <ActionErrorMessage code={failure?.code} trigger={failure} testId={`${testId}-error`} />
      {hasFields && !failure?.code && (
        <ResultToast
          tone="destructive"
          text={t('common.fixErrors')}
          trigger={failure}
          testId={`${testId}-field-errors`}
        />
      )}
      {saved && !failure && (
        <ResultToast tone="success" text={t('common.saved')} testId={`${testId}-saved`} />
      )}
    </>
  );
}
