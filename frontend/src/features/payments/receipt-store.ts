'use client';

import { useSyncExternalStore } from 'react';
import type { ReceiptLanguage } from './types';

/**
 * The receipt opened last (F-105 AC-49). Getting the PDF writes on the server: the first one is the
 * original, the next ones are duplicates. So the request belongs to the click on "Imprimer", never to
 * the display of a page: a refresh, a reload, a prefetch or React rendering twice asks for nothing.
 * Kept in memory only, one at a time: it holds names.
 */
export type ReceiptPrint = {
  status: 'loading' | 'ready' | 'failed';
  pdf: Blob | null;
  copy: 'ORIGINAL' | 'DUPLICATE' | null;
  /** Of the failure. */
  code?: string;
};
type Ref = {
  establishmentId: string;
  paymentId: string;
  language: ReceiptLanguage;
  /** `paperOf` the payment: with something else to print, the old paper is not shown (AC-50). */
  paper?: string;
};

const keyOf = (r: Ref) => [r.establishmentId, r.paymentId, r.language, r.paper].join('/');
let current: { key: string; print: ReceiptPrint } | null = null;
const listeners = new Set<() => void>();

function set(next: typeof current) {
  current = next;
  for (const listener of listeners) listener();
}

/**
 * One request for one paper: a second click while it is on its way, or already here, asks nothing.
 * After a failure, a click asks again.
 */
export async function openReceipt(ref: Ref): Promise<void> {
  const key = keyOf(ref);
  if (current?.key === key && current.print.status !== 'failed') return;
  const mine = { key, print: { status: 'loading', pdf: null, copy: null } as ReceiptPrint };
  set(mine);
  let print: ReceiptPrint;
  try {
    const res = await fetch('/bff/receipt-prints', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        establishmentId: ref.establishmentId,
        paymentId: ref.paymentId,
        language: ref.language,
      }),
      cache: 'no-store',
    });
    if (res.ok) {
      const copy = res.headers.get('X-Receipt-Copy');
      print = {
        status: 'ready',
        pdf: await res.blob(),
        copy: copy === 'ORIGINAL' || copy === 'DUPLICATE' ? copy : null,
      };
    } else {
      const body = (await res.json().catch(() => null)) as { code?: string } | null;
      print = { status: 'failed', pdf: null, copy: null, code: body?.code ?? 'server.error' };
    }
  } catch {
    print = { status: 'failed', pdf: null, copy: null, code: 'server.error' };
  }
  // Forgotten, or another receipt was opened meanwhile: this one is not shown.
  if (current === mine) set({ key, print });
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** `null`: nobody clicked for this paper since the page was loaded. */
export function useReceipt(ref: Ref): ReceiptPrint | null {
  const key = keyOf(ref);
  return useSyncExternalStore(
    subscribe,
    () => (current?.key === key ? current.print : null),
    () => null,
  );
}

/** The payment was cancelled, a cheque rejected or returned: the paper of before is wrong. */
export function forgetReceipt() {
  set(null);
}
