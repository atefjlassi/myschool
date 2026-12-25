'use client';

import { unstable_rethrow } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useRouter } from '@/i18n/navigation';
import type { ActionFailure } from './types';

/**
 * Runs a money Server Action from a client component. On success the server data is refreshed, and
 * after a refusal that says it is out of date. A lost connection is a `server.error`: nobody knows
 * whether the action was done, so the data is refreshed too, and a key or a version makes a retry safe.
 */
const OUT_OF_DATE = [
  'resource.conflict',
  'payment.keyReused',
  'creditUse.exceedsCredit',
  'refund.exceedsCredit',
];

export function useMoneyAction() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const [failures, setFailures] = useState(0);

  function run<R extends { ok: true }>(
    action: () => Promise<R | ActionFailure>,
    options: {
      onSuccess?: (result: R) => void;
      onFailure?: (failure: ActionFailure) => void;
      /** The caller opens another page: no refresh, and the form stays as it was sent. */
      leaves?: boolean;
    } = {},
  ) {
    startTransition(async () => {
      let result: R | ActionFailure;
      try {
        result = await action();
      } catch (e) {
        unstable_rethrow(e); // the redirect to the login page
        result = { ok: false, code: 'server.error' };
      }
      if (result.ok) {
        setFailure(null);
        options.onSuccess?.(result);
        if (!options.leaves) router.refresh();
        return;
      }
      const refused = result;
      // Together with the end of `pending`: the message never stands beside a disabled button.
      startTransition(() => {
        setFailure(refused);
        setFailures((n) => n + 1);
        options.onFailure?.(refused);
      });
      const { code } = refused;
      if (code && (OUT_OF_DATE.includes(code) || (code === 'server.error' && !options.leaves))) {
        router.refresh();
      }
    });
  }

  /** `failures`: how many so far; an effect asked again after each one shows what is true now. */
  return { pending, failure, failures, run, setFailure };
}
