import type { AccountInstallment, InstallmentLabel } from '@/features/payments/types';
import { compareAmounts, isZero, subtractAmounts, sumAmounts } from '@/lib/money';
import { BEFORE } from './plan';
import { addMonths, byMonth, groupByMonth, monthOf, sumMoney } from './student';
import type { Installment } from './types';

/** One month of a school year, as a box of `YearStrip`. */
export type StripMonth = {
  month: string;
  /** `null`: an amount of zero. */
  label: InstallmentLabel | null;
  total: string;
  left: string;
  /** Part paid or covered, from 0 to 100. */
  filled: number;
};

/** For the width of a bar only: amounts themselves are never numbers. */
const share = (part: string, whole: string) =>
  isZero(whole) ? 0 : Math.min(100, Math.max(0, (Number(part) / Number(whole)) * 100));

export const yearStrip = (installments: readonly Installment[], today: string): StripMonth[] =>
  groupByMonth(installments).map(({ month, items }) => {
    const { total, received, left, label } = sumMoney(items, today);
    return { month, label, total, left, filled: share(received, total) };
  });

/** Every month from the first to the last, so that the children of a family line up; `before` first. */
export function stripMonths(strips: ReadonlyArray<readonly StripMonth[]>): string[] {
  const all = strips.flatMap((s) => s.map((m) => m.month));
  const used = all.filter((m) => m !== BEFORE).sort();
  const last = used.at(-1);
  const months: string[] = all.includes(BEFORE) ? [BEFORE] : [];
  for (let m = used[0]; last && m <= last; m = addMonths(m, 1)) months.push(m);
  return months;
}

/** The month to open first: the oldest late one, else the current or next one, else the last. */
export const openingMonth = (strip: readonly StripMonth[], today: string): string | null =>
  (
    strip.find((m) => m.label === 'LATE') ??
    strip.find((m) => m.month >= today.slice(0, 7)) ??
    strip.at(-1)
  )?.month ?? null;

type Open = Pick<AccountInstallment, 'id' | 'dueDate' | 'left'>;

/** What stays late once `applied` (installment id → amount) is paid. */
export const lateAfter = (
  installments: readonly Open[],
  today: string,
  applied: ReadonlyMap<string, string> = new Map(),
) =>
  sumAmounts(
    installments
      .filter((i) => i.dueDate < today)
      .map((i) => subtractAmounts(i.left, applied.get(i.id) ?? '0.000')),
  );

/** By child, the months with something left, and what `applied` pays in each. */
export function openStrips(
  installments: readonly AccountInstallment[],
  today: string,
  applied: ReadonlyMap<string, string>,
): Map<string, StripMonth[]> {
  const byChild = new Map<string, Map<string, AccountInstallment[]>>();
  for (const i of installments) {
    const months = byChild.get(i.studentId) ?? new Map<string, AccountInstallment[]>();
    byChild.set(i.studentId, months.set(monthOf(i), [...(months.get(monthOf(i)) ?? []), i]));
  }
  return new Map(
    [...byChild].map(([child, months]) => [
      child,
      [...months]
        .sort(([a], [b]) => byMonth(a, b))
        .map(([month, items]) => {
          const total = sumAmounts(items.map((i) => i.left));
          const given = sumAmounts(items.map((i) => applied.get(i.id) ?? '0.000'));
          const left = subtractAmounts(total, given);
          return {
            month,
            total,
            left,
            filled: share(given, total),
            label: openLabel(left, given, lateAfter(items, today, applied)),
          };
        }),
    ]),
  );
}

function openLabel(left: string, given: string, late: string): InstallmentLabel {
  if (compareAmounts(left, '0.000') <= 0) return 'PAID';
  if (!isZero(late)) return 'LATE';
  return isZero(given) ? 'UPCOMING' : 'PARTIAL';
}
