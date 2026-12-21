'use client';

import { useSyncExternalStore } from 'react';

const noSubscription = () => () => {};

/**
 * `false` during SSR and hydration, `true` after: interactive controls that must not fire before
 * hydration stay disabled until then (frontend/CLAUDE.md, "Avoid flaky e2e").
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
}
