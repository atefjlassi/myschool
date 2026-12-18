'use client';

import { useCallback, useMemo, useSyncExternalStore } from 'react';

/**
 * Unsaved wizard input survives a language switch (AC-11, design §8.6): switching locale remounts
 * the page, so form values live in `sessionStorage` (never `localStorage`; no minors' data) under
 * one key per (tenant, step, establishment). Cleared on a successful save and on logout.
 *
 * Hydration-safe: the server snapshot is "no draft", so the first render uses the server data and
 * the stored draft (if any) replaces it right after hydration.
 */
export const DRAFT_PREFIX = 'myschool.draft.';

const listeners = new Set<() => void>();
const memory = new Map<string, string>();

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

function read(key: string): string | null {
  const s = storage();
  try {
    return s ? s.getItem(key) : (memory.get(key) ?? null);
  } catch {
    return memory.get(key) ?? null;
  }
}

function write(key: string, value: string | null) {
  const s = storage();
  try {
    if (s) {
      if (value === null) s.removeItem(key);
      else s.setItem(key, value);
    } else if (value === null) memory.delete(key);
    else memory.set(key, value);
  } catch {
    if (value === null) memory.delete(key);
    else memory.set(key, value);
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function draftKey(...parts: Array<string | null | undefined>): string {
  return DRAFT_PREFIX + parts.map((p) => p ?? '-').join('.');
}

/** Removes every wizard draft (logout). */
export function clearAllDrafts() {
  const s = storage();
  if (s) {
    for (const key of Object.keys(s)) if (key.startsWith(DRAFT_PREFIX)) s.removeItem(key);
  }
  memory.clear();
  for (const listener of listeners) listener();
}

/**
 * `[value, setValue, clear, isDraft]`: `value` is the stored draft or `initial`; `setValue`
 * stores a new draft; `clear` drops it (back to `initial`).
 */
export function useFormDraft<T>(
  key: string,
  initial: T,
): [T, (next: T | ((prev: T) => T)) => void, () => void, boolean] {
  const raw = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => null,
  );
  const value = useMemo<T>(() => {
    if (raw === null) return initial;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return initial;
    }
  }, [raw, initial]);

  const setValue = useCallback(
    (next: T | ((prev: T) => T)) => {
      const current = (() => {
        const stored = read(key);
        if (stored === null) return initial;
        try {
          return JSON.parse(stored) as T;
        } catch {
          return initial;
        }
      })();
      const resolved = typeof next === 'function' ? (next as (prev: T) => T)(current) : next;
      write(key, JSON.stringify(resolved));
    },
    [key, initial],
  );
  const clear = useCallback(() => write(key, null), [key]);
  return [value, setValue, clear, raw !== null];
}
