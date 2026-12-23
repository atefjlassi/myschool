'use client';

import { useEffect, useState } from 'react';

export type BffState<T> =
  { status: 'idle' | 'loading' | 'error' | 'expired'; data: null } | { status: 'ready'; data: T };

/**
 * Reads a `/bff/*` route when `body` changes (`null` = nothing to load). A late answer to an older
 * question is dropped. Another `reloadKey` (without `:`) asks again with the same body.
 */
export function useBff<T>(
  path: string,
  body: Record<string, unknown> | null,
  { delay = 0, reloadKey = 0 }: { delay?: number; reloadKey?: number | string } = {},
): BffState<T> {
  const key = body && `${reloadKey}:${JSON.stringify(body)}`;
  const [answer, setAnswer] = useState<{ key: string; state: BffState<T> } | null>(null);

  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      let state: BffState<T>;
      try {
        const res = await fetch(path, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: key.slice(key.indexOf(':') + 1),
          signal: controller.signal,
        });
        state = res.ok
          ? { status: 'ready', data: (await res.json()) as T }
          : { status: res.status === 401 ? 'expired' : 'error', data: null };
      } catch {
        state = { status: 'error', data: null };
      }
      if (!controller.signal.aborted) setAnswer({ key, state });
    }, delay);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [path, key, delay]);

  if (!key) return { status: 'idle', data: null };
  return answer?.key === key ? answer.state : { status: 'loading', data: null };
}
