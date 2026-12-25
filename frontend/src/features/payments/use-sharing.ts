'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ProposalAnswer, SharingProposal, SharingProposalRequest } from './types';

export type SharingState =
  | { status: 'ready'; proposal: SharingProposal }
  | { status: 'refused'; code: string }
  | { status: 'failed' | 'expired' };

async function propose(body: string): Promise<SharingState> {
  try {
    const res = await fetch('/bff/sharing-proposals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
    if (!res.ok) return { status: res.status === 401 ? 'expired' : 'failed' };
    const answer = (await res.json()) as ProposalAnswer;
    return answer.proposal
      ? { status: 'ready', proposal: answer.proposal }
      : { status: 'refused', code: answer.code ?? 'unknown' };
  } catch {
    return { status: 'failed' };
  }
}

/**
 * The sharing of the server while the user types (F-105 AC-7, AC-9, AC-10); `request` = `null`: no
 * amount yet. `now()` asks at once, for an Enter pressed before the pause of the typing.
 */
export function useSharing(
  establishmentId: string,
  familyId: string,
  request: SharingProposalRequest | null,
) {
  const [attempt, setAttempt] = useState(0);
  const body = request && JSON.stringify({ establishmentId, familyId, request });
  const key = body && `${attempt}:${body}`;
  const [answer, setAnswer] = useState<{ key: string; state: SharingState } | null>(null);
  const [last, setLast] = useState<SharingProposal | null>(null);
  const flight = useRef<{ key: string; answer: Promise<SharingState> } | null>(null);

  const ask = useCallback((wanted: string) => {
    if (flight.current?.key === wanted) return flight.current.answer;
    const promise = propose(wanted.slice(wanted.indexOf(':') + 1)).then((state) => {
      // A late answer to an older question is dropped.
      if (flight.current?.key === wanted) {
        setAnswer({ key: wanted, state });
        if (state.status === 'ready') setLast(state.proposal);
      }
      return state;
    });
    flight.current = { key: wanted, answer: promise };
    return promise;
  }, []);

  useEffect(() => {
    if (!key) return;
    const timer = setTimeout(() => void ask(key), 250);
    return () => clearTimeout(timer);
  }, [key, ask]);

  const state = key && answer?.key === key ? answer.state : null;
  return {
    /** `null`: nothing typed, or still calculating. */
    state,
    loading: !!key && !state,
    /** The answer, else the one before it: the screen does not blink while the user types. */
    proposal: !key ? null : state ? (state.status === 'ready' ? state.proposal : null) : last,
    now: () => (key ? ask(key) : null),
    reload: () => setAttempt((n) => n + 1),
  };
}
