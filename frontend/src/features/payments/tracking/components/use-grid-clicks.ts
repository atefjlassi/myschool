'use client';

import { unstable_rethrow } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from '@/i18n/navigation';
import type { payMonth } from '../../actions';
import type { ActionFailure, GridClick, GridStudent, PaymentGrid } from '../../types';
import { cellOf, isSettled } from '../grid';
import type { BoxPlace } from './MonthBox';

const boxKey = ({ row, month }: BoxPlace) => `${row.student.id}/${month}`;

/** A second press on the same circle so soon is the same click (README, choice 2). */
const DOUBLE_MS = 700;
/** The totals and the numbers of the tabs are asked again once the clicks have stopped. */
const PAUSE_MS = 1_500;

type Kept = { at: number; row: GridStudent };

/**
 * The rows on the screen, and the one-click payments (F-106 AC-47, AC-55, AC-56). The answer of a click has
 * the new row, so the table changes at once and the page is asked again later. A box is never shown as
 * paid before the payment is saved. A lost answer keeps its key: the next click on this box sends it
 * again, so nothing is paid twice.
 */
export function useGridClicks({
  grid,
  input,
  action,
  onSaved,
  onFailed,
}: {
  grid: PaymentGrid;
  /** Of every click: ids of the table and the date of the payments. */
  input: { tenantId: string; establishmentId: string; academicYearId: string; paymentDate: string };
  action: typeof payMonth;
  onSaved: (place: BoxPlace, click: GridClick) => void;
  onFailed: (place: BoxPlace, failure: ActionFailure) => void;
}) {
  const router = useRouter();
  const [kept, setKept] = useState<ReadonlyMap<string, Kept>>(new Map());
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const [seen, setSeen] = useState(grid);
  /** When the page on the screen was asked: rows changed since then are newer than it. */
  const [asked, setAsked] = useState(0);
  if (grid !== seen) {
    setSeen(grid);
    setKept(new Map([...kept].filter(([, k]) => k.at > asked)));
  }
  const last = useRef<{ key: string; at: number } | null>(null);
  const running = useRef(new Set<string>());
  const keys = useRef(new Map<string, { sent: string; key: string }>());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    // The lost click was saved after all: its key is done. Kept, it would answer for a payment that may be
    // cancelled since.
    for (const key of keys.current.keys()) {
      const [id, month] = key.split('/');
      const row = grid.students.find((s) => s.student.id === id);
      const cell = row && cellOf(row, month);
      if (cell && isSettled(cell)) keys.current.delete(key);
    }
  }, [grid]);

  const refresh = useCallback(() => {
    clearTimeout(timer.current);
    setAsked(Date.now());
    router.refresh();
  }, [router]);
  const refreshLater = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(refresh, PAUSE_MS);
  };

  const students = grid.students.map((s) => kept.get(s.student.id)?.row ?? s);

  /** True when the press follows at once the one that paid this box, or the box is being saved. */
  function repeated(place: BoxPlace): boolean {
    const key = boxKey(place);
    const paid = last.current;
    if (paid?.key === key && Date.now() - paid.at < DOUBLE_MS) {
      paid.at = Date.now();
      return true;
    }
    return running.current.has(key);
  }

  async function pay(place: BoxPlace) {
    const { row, month } = place;
    const cell = cellOf(row, month);
    if (!cell) return;
    const key = boxKey(place);
    last.current = { key, at: Date.now() };
    const sent = `${cell.left}/${input.paymentDate}`;
    const known = keys.current.get(key);
    const idempotencyKey = known?.sent === sent ? known.key : crypto.randomUUID();
    keys.current.set(key, { sent, key: idempotencyKey });
    running.current.add(key);
    setPending(new Set(running.current));
    clearTimeout(timer.current);
    let result: Awaited<ReturnType<typeof payMonth>>;
    try {
      result = await action({
        ...input,
        studentId: row.student.id,
        month,
        left: cell.left,
        idempotencyKey,
      });
    } catch (e) {
      unstable_rethrow(e);
      result = { ok: false, code: 'server.error' };
    }
    running.current.delete(key);
    setPending(new Set(running.current));
    if (result.ok) {
      const { click } = result;
      keys.current.delete(key);
      setKept((all) => new Map(all).set(row.student.id, { at: Date.now(), row: click.row }));
      refreshLater();
      onSaved(place, click);
      return;
    }
    if (result.code !== 'server.error') keys.current.delete(key);
    if (result.code === 'resource.conflict' || result.code === 'server.error') refresh();
    // The click before this one may still wait for its refresh.
    else refreshLater();
    onFailed(place, result);
  }

  /** After an undo: the next press on this box is a new click. */
  const forgetPress = () => {
    last.current = null;
  };

  return {
    students,
    isPending: (place: BoxPlace) => pending.has(boxKey(place)),
    repeated,
    pay,
    forgetPress,
    refresh,
  };
}
