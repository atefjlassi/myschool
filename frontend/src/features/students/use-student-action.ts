'use client';

import { useState, useTransition } from 'react';
import { useRouter } from '@/i18n/navigation';
import type { ActionFailure, ActionResult } from './types';

/**
 * Runs a students Server Action from a client component: pending state and the failure (code,
 * field errors, duplicates). On success: `onSuccess`, then the returned page (`next`, with its
 * `?done=` status) or a refresh. A stale version (`resource.conflict`) refreshes the server data.
 */
export function useStudentAction() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [failure, setFailure] = useState<ActionFailure | null>(null);

  function run(
    action: () => Promise<ActionResult>,
    options: {
      onSuccess?: (result: Extract<ActionResult, { ok: true }>) => void;
      onFailure?: (failure: ActionFailure) => void;
    } = {},
  ) {
    startTransition(async () => {
      const result = await action();
      if (result.ok) {
        setFailure(null);
        options.onSuccess?.(result);
        // One navigation only: each detail render writes a `viewed` audit event (AC-32).
        if (result.next) router.push(result.next, { scroll: false });
        else router.refresh();
        return;
      }
      setFailure(result);
      options.onFailure?.(result);
      if (result.code === 'resource.conflict') router.refresh();
    });
  }

  return { pending, failure, run, setFailure };
}
