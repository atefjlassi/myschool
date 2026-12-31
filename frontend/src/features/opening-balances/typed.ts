import { editableAmount, isZero, parseAmount } from '@/lib/money';
import type { OpeningBalance, OpeningBalanceRow, OpeningBalanceStudent } from './types';

/** What is typed on the line of a student (F-110 AC-1 to AC-3). */
export type Typed = { owed: string; ahead: string };
export type TypedError = 'both' | 'owed' | 'ahead';

export function typedOf(balance: OpeningBalance | null | undefined): Typed {
  const text = balance ? editableAmount(balance.amount) : '';
  return {
    owed: balance?.kind === 'OWED' ? text : '',
    ahead: balance?.kind === 'PAID_AHEAD' ? text : '',
  };
}

/** `null` = up to date; `'invalid'` = not an amount. Zero is the same as nothing. */
function amountOf(text: string): string | null | 'invalid' {
  if (!text.trim()) return null;
  const amount = parseAmount(text);
  return amount === null ? 'invalid' : isZero(amount) ? null : amount;
}

export function errorOf(typed: Typed): TypedError | null {
  const [owed, ahead] = [amountOf(typed.owed), amountOf(typed.ahead)];
  if (owed === 'invalid') return 'owed';
  if (ahead === 'invalid') return 'ahead';
  return owed && ahead ? 'both' : null;
}

/** The row to send, or `null`: the same as saved, or a mistake. */
export function rowOf(student: OpeningBalanceStudent, typed: Typed): OpeningBalanceRow | null {
  if (errorOf(typed)) return null;
  const [owed, ahead] = [amountOf(typed.owed), amountOf(typed.ahead)];
  const kind = owed ? 'OWED' : ahead ? 'PAID_AHEAD' : null;
  const amount = owed ?? ahead;
  const now = student.balance ?? null;
  if (kind === (now?.kind ?? null) && amount === (now?.amount ?? null)) return null;
  return { studentId: student.student.id, version: student.version ?? null, kind, amount };
}

/** Something typed that is not saved: also a mistake. */
export const isChanged = (student: OpeningBalanceStudent, typed: Typed) =>
  errorOf(typed) !== null || rowOf(student, typed) !== null;
