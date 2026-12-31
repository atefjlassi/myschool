import type { InstallmentLabel } from '@/features/payments/types';
import { isZero, subtractAmounts, sumAmounts } from '@/lib/money';
import { BEFORE } from './plan';
import type {
  FamilyFeeChild,
  FamilyFees,
  Fee,
  FeePlan,
  Installment,
  StudentDiscount,
} from './types';

/** Pure helpers of the student fee screens (F-104 part E). Months are `YYYY-MM`. */

/** `addMonths('2026-12', 1)` → `2027-01`. */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const total = y * 12 + m - 1 + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
}

/** Period of a debt from before the first month billed (F-110). */
export const OPENING = 'OPENING';

/**
 * Where an installment is shown: its own month, the month it is due (term, once), or `before` for an opening
 * balance. Same rule as `MonthSums.monthOf` of the backend: `docs/testing/fee-months.json`.
 */
export const monthOf = (i: Pick<Installment, 'periodKey' | 'dueDate'>) =>
  i.periodKey === OPENING
    ? BEFORE
    : /^\d{4}-\d{2}$/.test(i.periodKey)
      ? i.periodKey
      : i.dueDate.slice(0, 7);

/** Months in order, `before` first. */
export const byMonth = (a: string, b: string) =>
  a === b ? 0 : a === BEFORE ? -1 : b === BEFORE ? 1 : a.localeCompare(b);

/** The fees of a family come without the class of the children: it is on the family itself. */
export function withEnrollments(
  fees: FamilyFees,
  children: ReadonlyArray<Pick<FamilyFeeChild, 'id' | 'currentEnrollment'>>,
): FamilyFees {
  const byId = new Map(children.map((c) => [c.id, c.currentEnrollment]));
  return {
    ...fees,
    children: fees.children.map((c) => ({
      ...c,
      currentEnrollment: c.currentEnrollment ?? (c.id ? byId.get(c.id) : null),
    })),
  };
}

export type MonthGroup = {
  month: string;
  total: string;
  /** `null`: the amounts of the month have different due dates, shown on each line. */
  dueDate: string | null;
  items: Installment[];
};

export function groupByMonth(installments: readonly Installment[]): MonthGroup[] {
  const months = new Map<string, Installment[]>();
  for (const i of installments) months.set(monthOf(i), [...(months.get(monthOf(i)) ?? []), i]);
  return [...months]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, items]) => ({
      month,
      items,
      total: sumAmounts(items.map((i) => i.amount)),
      dueDate: new Set(items.map((i) => i.dueDate)).size === 1 ? items[0].dueDate : null,
    }));
}

/** What an installment received and what is left of it (F-105 AC-16). */
export function moneyOf(i: Installment) {
  const paid = i.paid ?? '0.000';
  const covered = i.covered ?? '0.000';
  const received = sumAmounts([paid, covered]);
  return { paid, covered, received, left: i.left ?? subtractAmounts(i.amount, received) };
}

/** The same for several installments, with the label of AC-16 on their sums. */
export function sumMoney(items: readonly Installment[], today: string) {
  const each = items.map((i) => ({ ...moneyOf(i), late: i.dueDate < today }));
  const total = sumAmounts(items.map((i) => i.amount));
  const covered = sumAmounts(each.map((i) => i.covered));
  const received = sumAmounts(each.map((i) => i.received));
  const left = sumAmounts(each.map((i) => i.left));
  const late = sumAmounts(each.filter((i) => i.late).map((i) => i.left));
  const by = new Set(items.flatMap((i) => i.coveredBy ?? []));
  const label = (): InstallmentLabel | null => {
    if (isZero(total)) return null;
    if (isZero(left)) {
      if (isZero(covered)) return 'PAID';
      if (by.size > 1) return 'COVERED_BY_BOTH';
      return by.has('BILL_OF_EXCHANGE') ? 'COVERED_BY_BILL' : 'COVERED_BY_CHEQUE';
    }
    if (!isZero(late)) return 'LATE';
    return isZero(received) ? 'UPCOMING' : 'PARTIAL';
  };
  return { total, received, left, late, label: label() };
}

/** Price of a level in a month: the last one that has started, else the first one. */
export function priceAt(fee: Fee, levelId: string, month: string): string | null {
  const prices = fee.prices
    .filter((p) => p.offeredLevelId === levelId)
    .sort((a, b) => a.fromMonth.localeCompare(b.fromMonth));
  return (prices.filter((p) => p.fromMonth <= month).at(-1) ?? prices[0])?.amount ?? null;
}

/** The same, or `null` once the fee is stopped. */
export const chargedPrice = (fee: Fee, levelId: string, month: string) =>
  fee.stoppedFrom && month >= fee.stoppedFrom ? null : priceAt(fee, levelId, month);

/** The fees a discount lowers. */
export function discountedFees(
  discount: Pick<StudentDiscount, 'type' | 'feeId'>,
  plan: FeePlan,
): Fee[] {
  const { siblingFeeIds, staffFeeIds } = plan.discountRules;
  const ids =
    discount.type === 'INDIVIDUAL'
      ? [discount.feeId]
      : discount.type === 'SIBLING'
        ? siblingFeeIds
        : staffFeeIds;
  return plan.fees.filter((f) => ids.includes(f.id));
}

/** Months from `first` to `last` included; both optional. */
export const between = (months: readonly string[], first?: string | null, last?: string | null) =>
  months.filter((m) => (!first || m >= first) && (!last || m <= last));

/** The wanted month when it is offered, else the closest later one, else the last. */
export const pickMonth = (options: readonly string[], wanted: string) =>
  options.find((m) => m >= wanted) ?? options.at(-1) ?? wanted;

/** Do two ranges of months touch? `null` = until the end of the year. */
export const overlaps = (
  a: { from: string; to?: string | null },
  b: { from: string; to?: string | null },
) => (!a.to || a.to >= b.from) && (!b.to || b.to >= a.from);
