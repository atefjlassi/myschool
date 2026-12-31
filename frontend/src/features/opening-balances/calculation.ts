import type { OpeningBalanceKind } from './types';

/**
 * The balance of one line of the Excel file (F-110 AC-26), in whole millimes: no decimal number touches money.
 * Same calculation as `OpeningCalculation` of the backend; both are tested with
 * `docs/testing/opening-balances.json`.
 */
export type Balance = { kind: OpeningBalanceKind; amount: string } | null;

export const NOT_CONCERNED = '-';

const millimes = (amount: string | null) => BigInt((amount ?? '0.000').replace('.', ''));

export function balanceOf(line: {
  monthly: string;
  /** Received; `null` = nothing, `-` = the month is not for this student. */
  months: ReadonlyArray<string | null>;
  otherOwed: string | null;
  paidAhead: string | null;
}): Balance {
  const counted = line.months.filter((m) => m !== NOT_CONCERNED);
  const due = millimes(line.monthly) * BigInt(counted.length);
  const received = counted.reduce((sum, m) => sum + millimes(m), BigInt(0));
  const balance = due + millimes(line.otherOwed) - received - millimes(line.paidAhead);
  if (balance === BigInt(0)) return null;
  const digits = String(balance < 0 ? -balance : balance).padStart(4, '0');
  return {
    kind: balance > 0 ? 'OWED' : 'PAID_AHEAD',
    amount: `${digits.slice(0, -3)}.${digits.slice(-3)}`,
  };
}
