'use client';

import { useState } from 'react';
import type { ActionFailure, ActionResult } from './types';
import { useMoneyAction } from './use-money-action';

/**
 * Idempotency keys of the actions on the credit of a family (F-105 AC-13, AC-25, AC-27). A lost
 * answer is known by nobody, so the key outlives the dialog and a reload of the page: it stays, for
 * this family, school and action, until the server says what became of it. Only ids are kept.
 */
type Slot = { action: 'refund' | 'use-credit'; establishmentId: string; familyId: string };
const nameOf = (s: Slot) => `money-key:${s.action}/${s.establishmentId}/${s.familyId}`;
/** When the browser refuses the storage. */
const memory = new Map<string, string>();

function keyOf(slot: Slot): string {
  const name = nameOf(slot);
  let key = memory.get(name) ?? null;
  try {
    key = sessionStorage.getItem(name) ?? key;
  } catch {
    // Private mode: the memory is enough until a reload.
  }
  if (key) return key;
  const made = crypto.randomUUID();
  try {
    sessionStorage.setItem(name, made);
  } catch {
    memory.set(name, made);
  }
  return made;
}

function forgetKey(slot: Slot) {
  memory.delete(nameOf(slot));
  try {
    sessionStorage.removeItem(nameOf(slot));
  } catch {
    // Nothing was kept there.
  }
}

/**
 * Sends a money action with its key.
 * - Lost answer, nothing changed since: the same request goes again, so the server answers with what
 *   it recorded the first time.
 * - Lost answer, other content: the same key, so the server refuses (`payment.keyReused`) if the
 *   first one was recorded, and records it otherwise.
 * - `payment.keyReused`: the key is used up and the user knows. Changed content, or a new form, is a
 *   new action.
 * - Any other refusal keeps the key: it does not say what became of an earlier lost request.
 */
export function useKeyedAction<I extends object>(
  slot: Slot,
  /** What the user typed, as a text to compare. */
  typed: string,
  send: (input: I & { idempotencyKey: string }) => Promise<ActionResult>,
  { onClose, onDone }: { onClose: () => void; onDone: () => void },
) {
  const { pending, failure, failures, run } = useMoneyAction();
  const [last, setLast] = useState<{ typed: string; input: I; code?: string } | null>(null);
  const unchanged = last?.typed === typed;
  const usedUp = last?.code === 'payment.keyReused';
  return {
    pending,
    failure,
    failures,
    /** The request whose answer was lost, while nothing has changed. */
    lost: last?.code === 'server.error' && unchanged ? last.input : null,
    submit(input: I) {
      if (usedUp && !unchanged) forgetKey(slot);
      run(() => send({ ...input, idempotencyKey: keyOf(slot) }), {
        onSuccess: () => {
          forgetKey(slot);
          onDone();
        },
        onFailure: ({ code }: ActionFailure) => setLast({ typed, input, code }),
      });
    },
    close() {
      if (usedUp) forgetKey(slot);
      onClose();
    },
  };
}
