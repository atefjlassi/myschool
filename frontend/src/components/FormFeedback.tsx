'use client';

import { CheckCircle2Icon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { ActionErrorMessage } from '@/features/platform/ActionErrorMessage';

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
        <p
          role="alert"
          data-testid={`${testId}-field-errors`}
          className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400"
        >
          {t('common.fixErrors')}
        </p>
      )}
      {saved && !failure && (
        <p
          role="status"
          data-testid={`${testId}-saved`}
          className="flex items-center gap-2 text-sm text-green-600 dark:text-green-500"
        >
          <CheckCircle2Icon className="size-4" />
          {t('common.saved')}
        </p>
      )}
    </>
  );
}
