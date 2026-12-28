'use client';

import { useTranslations } from 'next-intl';
import { ActionErrorMessage } from '@/features/platform/ActionErrorMessage';
import { Notice } from './Notice';

/** The failure shape of Server Actions (`errors.codes.*` code and field errors by API path). */
export type FeedbackFailure = { code?: string; fieldErrors?: Record<string, string> };

/**
 * Result of a save: the translated error code (`role="alert"`), a hint when inputs carry field
 * errors, or a "saved" status.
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
      <ActionErrorMessage code={failure?.code} testId={`${testId}-error`} />
      {hasFields && !failure?.code && (
        <Notice tone="destructive" role="alert" testId={`${testId}-field-errors`}>
          {t('common.fixErrors')}
        </Notice>
      )}
      {saved && !failure && (
        <Notice tone="success" role="status" testId={`${testId}-saved`}>
          {t('common.saved')}
        </Notice>
      )}
    </>
  );
}
