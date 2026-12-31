import { intlLocale } from '@/lib/dates';
import type { DiscountValue, Fee, FeePlan } from './types';

/** Pure helpers of the fee plan screens (F-104). Months are `YYYY-MM` and compare as text. */

/** Every month of a school year. */
export function monthsOf(year: { startDate: string; endDate: string }): string[] {
  const months: string[] = [];
  let [y, m] = year.startDate.split('-').map(Number);
  const last = year.endDate.slice(0, 7);
  for (;;) {
    const month = `${y}-${String(m).padStart(2, '0')}`;
    if (month > last) return months;
    months.push(month);
    if (++m > 12) {
      m = 1;
      y++;
    }
  }
}

/** Not a month: what is from before the first month billed, or from earlier years ("Avant", F-106, F-110). */
export const BEFORE = 'before';
const BEFORE_NAME = { fr: 'avant', ar: 'سابقا' } as const;
const beforeName = (locale: string) => (locale === 'ar' ? BEFORE_NAME.ar : BEFORE_NAME.fr);

/** `2027-01` → "janvier 2027" / "جانفي 2027"; without the year: "janvier". */
export function monthName(month: string, locale: string, withYear = true): string {
  if (month === BEFORE) return beforeName(locale);
  return new Intl.DateTimeFormat(intlLocale(locale), {
    month: 'long',
    ...(withYear ? { year: 'numeric' as const } : {}),
    timeZone: 'UTC',
    numberingSystem: 'latn',
  }).format(new Date(`${month}-01T00:00:00Z`));
}

/** `2026-10` → "oct." / "أكتوبر", with the year when asked: "oct. 26". */
export function shortMonthName(month: string, locale: string, withYear = false): string {
  if (month === BEFORE) return beforeName(locale);
  return new Intl.DateTimeFormat(intlLocale(locale), {
    month: 'short',
    ...(withYear ? { year: '2-digit' as const } : {}),
    timeZone: 'UTC',
    numberingSystem: 'latn',
  }).format(new Date(`${month}-01T00:00:00Z`));
}

/** First months offered for a change of an active plan; the next month is proposed (AC-10). */
export function changeMonths(
  months: readonly string[],
  billingStart: string,
  today: string,
): { options: string[]; proposed: string } {
  const options = months.filter((m) => m >= billingStart);
  const next = options.find((m) => m > today.slice(0, 7));
  return { options, proposed: next ?? options.at(-1) ?? billingStart };
}

export type LevelPrice = {
  amount: string;
  /** The price before it, still true for the earlier months (AC-10). */
  before: { amount: string; until: string } | null;
};

/** The last price of a level and the one it replaced, or `null`: the fee is not for this level. */
export function levelPrice(fee: Fee, levelId: string): LevelPrice | null {
  const prices = fee.prices
    .filter((p) => p.offeredLevelId === levelId)
    .sort((a, b) => a.fromMonth.localeCompare(b.fromMonth));
  const last = prices.at(-1);
  if (!last) return null;
  const previous = prices.at(-2);
  return {
    amount: last.amount,
    before: previous ? { amount: previous.amount, until: last.fromMonth } : null,
  };
}

/** The price that has started in a month, or `null`: none yet. */
export function startedPrice(fee: Fee, levelId: string, month: string): string | null {
  return pricesOf(fee, levelId).findLast((p) => p.fromMonth <= month)?.amount ?? null;
}

/** The next price already planned after a month. */
export const plannedPrice = (fee: Fee, levelId: string, month: string) =>
  pricesOf(fee, levelId).find((p) => p.fromMonth > month) ?? null;

const pricesOf = (fee: Fee, levelId: string) =>
  fee.prices
    .filter((p) => p.offeredLevelId === levelId)
    .sort((a, b) => a.fromMonth.localeCompare(b.fromMonth));

/** The automatic discounts of a plan that apply in a month (`null`: today), and the fees they lower. */
export function rulesAt(plan: FeePlan, month: string | null) {
  const { sibling, staff, siblingFeeIds, staffFeeIds } = plan.discountRules;
  const planned = plannedRules(plan).findLast((r) => month !== null && r.fromMonth <= month);
  return planned
    ? { ...planned, staff: planned.staff ?? null }
    : { sibling, staff: staff ?? null, siblingFeeIds, staffFeeIds };
}

export const plannedRules = (plan: FeePlan) =>
  [...plan.discountRules.upcoming].sort((a, b) => a.fromMonth.localeCompare(b.fromMonth));

/** A rate or an amount as typed in a form. */
export type TypedDiscount = { text: string; unit: 'RATE' | 'AMOUNT' };

export const NO_DISCOUNT: TypedDiscount = { text: '', unit: 'RATE' };

export function typedDiscount(value: DiscountValue | null | undefined): TypedDiscount {
  if (value?.amount) {
    return { text: value.amount.replace(/\.000$/, '').replace('.', ','), unit: 'AMOUNT' };
  }
  return { text: value?.rate?.replace('.', ',') ?? '', unit: 'RATE' };
}

/** `12,5` → `"12.5"`, from 0 to 100 with 2 decimals; `null` when it is not a rate. */
export function parseRate(typed: string): string | null {
  const text = typed.trim().replace(',', '.');
  return /^(100(\.0{1,2})?|\d{1,2}(\.\d{1,2})?)$/.test(text) ? text : null;
}

export const planHref = (
  ref: { establishmentId: string; academicYearId: string },
  page: '' | '/activate' = '',
  extra = '',
) => `/fee-plan${page}?establishment=${ref.establishmentId}&year=${ref.academicYearId}${extra}`;
