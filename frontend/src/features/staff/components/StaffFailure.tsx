'use client';

import { useTranslations } from 'next-intl';
import { ResultToast } from '@/components/ResultToast';
import { ActionErrorMessage } from '@/features/platform/ActionErrorMessage';
import type { ActionFailure } from '../types';

/** Why a staff action failed, in a toast. After too many e-mails: how long to wait (AC-15). */
export function StaffFailure({ failure }: { failure: ActionFailure | null }) {
  const t = useTranslations('staff');
  if (failure?.code === 'request.rateLimited' && failure.retryAfterSeconds !== undefined) {
    return (
      <ResultToast
        tone="destructive"
        text={t('invite.tooMany', {
          minutes: Math.max(1, Math.ceil(failure.retryAfterSeconds / 60)),
        })}
        trigger={failure}
        testId="staff-error"
      />
    );
  }
  return <ActionErrorMessage code={failure?.code} trigger={failure} testId="staff-error" />;
}
