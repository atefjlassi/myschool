'use client';

import { useState, useTransition } from 'react';
import { useRouter } from '@/i18n/navigation';
import type { ActionFailure, ActionResult } from './types';

/** The page shows something that is no longer true. */
const OUTDATED = [
  'resource.conflict',
  'staff.accessStopped',
  'teacher.noAccess',
  'class.notFound',
  'academicYear.closed',
];

/** Runs a staff action: pending state, failure, then `onSuccess` and fresh data. */
export function useStaffAction() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [failure, setFailure] = useState<ActionFailure | null>(null);

  function run<T>(action: () => Promise<ActionResult<T>>, onSuccess: (data: T) => void) {
    startTransition(async () => {
      const result = await action();
      if (result.ok) {
        setFailure(null);
        onSuccess(result.data);
        router.refresh();
        return;
      }
      setFailure(result);
      // Somebody else was first: show what is true now.
      if (result.code && OUTDATED.includes(result.code)) router.refresh();
    });
  }

  return { pending, failure, run, clear: () => setFailure(null) };
}
