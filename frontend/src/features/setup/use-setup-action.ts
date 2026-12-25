'use client';

import { useState, useTransition } from 'react';
import { useRouter } from '@/i18n/navigation';
import type { ActionFailure, ActionResult } from './types';

/**
 * Runs a setup Server Action from a client form: pending state, the failure (code, field errors,
 * in-use ids) and a "saved" flag. On success: `onSuccess` (e.g. clear the draft), then the wizard's
 * next step (`next`) or a refresh of the server data (Settings). A stale version reloads the data.
 */
export function useSetupAction() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const [saved, setSaved] = useState(false);

  function run<R extends ActionResult>(
    action: () => Promise<R>,
    options: {
      onSuccess?: (result: R) => void;
      onFailure?: (result: ActionFailure) => void;
      /** The action revalidates, so its answer already holds this page: a refresh would load it twice. */
      fresh?: boolean;
    } = {},
  ) {
    setSaved(false);
    startTransition(async () => {
      const result = await action();
      if (result.ok) {
        setFailure(null);
        options.onSuccess?.(result);
        if (result.next) router.push(result.next);
        else {
          if (!options.fresh) router.refresh();
          setSaved(true);
        }
        return;
      }
      setFailure(result);
      options.onFailure?.(result);
      if (result.code === 'resource.conflict') router.refresh();
    });
  }

  return { pending, failure, saved, run, setFailure, setSaved };
}
