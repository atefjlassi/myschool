import { monthName } from '@/features/fees/plan';
import { monthOf } from '@/features/fees/student';
import { displayName } from '@/features/students/names';
import type { PersonNames } from '@/features/students/types';
import { TIME_ZONE } from '@/lib/dates';
import { formatAmount, sumAmounts } from '@/lib/money';
import type {
  AccountFamily,
  AccountInstallment,
  AccountStudent,
  Payment,
  ReceiptRef,
} from './types';

/** Text helpers of the payment screens (F-105). Isolates keep numbers in order in Arabic. */

export const ltr = (text: string) => `\u2066${text}\u2069`;
/** Text of unknown direction: a name, or something a user typed. */
export const isolate = (text: string) => `\u2068${text}\u2069`;

/** `"622.000"` → "622,000", for a sentence; the unit is said around it. */
export const amountText = (value: string) => ltr(formatAmount(value));

/** `2026-10-05` → "05/10/2026" in both languages. */
export const dayText = (date: string) => ltr(date.split('-').reverse().join('/'));

/** "14:30" in Tunis. */
export const timeText = (instant: string) =>
  ltr(
    new Intl.DateTimeFormat('fr-TN', {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone: TIME_ZONE,
      numberingSystem: 'latn',
    }).format(new Date(instant)),
  );

/** "2026-2027 / 00042" (AC-42). */
export const receiptNumber = (r: ReceiptRef) =>
  ltr(`${r.academicYearLabel} / ${String(r.number).padStart(5, '0')}`);

export const listJoin = (items: string[], locale: string) =>
  items.join(locale === 'ar' ? '، ' : ', ');

export const personText = (names: PersonNames, locale: string) =>
  isolate(displayName(names, locale, 'natural').text);

export const firstName = (s: PersonNames, locale: string) =>
  isolate(
    (locale === 'ar' ? s.firstNameAr || s.firstNameFr : s.firstNameFr || s.firstNameAr) ?? '',
  );

/** Last name of a family the caller may open; `null` = show the students instead (AC-2). */
export function familyName(family: AccountFamily, locale: string): string | null {
  if (!family.visible) return null;
  const { lastNameFr: fr, lastNameAr: ar } = family;
  return (locale === 'ar' ? ar || fr : fr || ar) || null;
}

export const studentNames = (students: readonly AccountStudent[], locale: string) =>
  listJoin(
    students.map((s) => personText(s, locale)),
    locale,
  );

// ------------------------------------------------------------------ lines by month and child

export type Line = {
  studentId: string;
  feeNameFr: string;
  feeNameAr?: string | null;
  periodKey: string;
  dueDate: string;
  /** Of the installment; unknown when it was deleted. */
  full: string | null;
  amount: string;
};
export type LineGroup = {
  key: string;
  month: string;
  studentId: string;
  dueDate: string;
  fees: string[];
  amount: string;
  /** Sum of the installments when only a part of it is paid. */
  partOf: string | null;
};

/** One row for the fees of a child in a month, in the order of the lines. */
export function groupLines(lines: readonly Line[], locale: string): LineGroup[] {
  const groups = new Map<string, Line[]>();
  for (const line of lines) {
    const key = `${monthOf(line)}/${line.studentId}`;
    groups.set(key, [...(groups.get(key) ?? []), line]);
  }
  return [...groups].map(([key, items]) => {
    const amount = sumAmounts(items.map((i) => i.amount));
    const full = items.every((i) => i.full) ? sumAmounts(items.map((i) => i.full!)) : amount;
    const name = (i: Line) => (locale === 'ar' && i.feeNameAr ? i.feeNameAr : i.feeNameFr);
    return {
      key,
      month: monthOf(items[0]),
      studentId: items[0].studentId,
      dueDate: items[0].dueDate,
      fees: [...new Set(items.map(name))],
      amount,
      partOf: full === amount ? null : full,
    };
  });
}

/** An amount on an installment, as a line to group. */
export const installmentLine = (i: AccountInstallment, amount: string): Line => ({
  studentId: i.studentId,
  feeNameFr: i.feeNameFr,
  feeNameAr: i.feeNameAr,
  periodKey: i.periodKey,
  dueDate: i.dueDate,
  full: i.amount,
  amount,
});

/** The dates reach the same month of another year: a month then needs its year. */
export function severalYears(items: ReadonlyArray<{ dueDate: string }>): boolean {
  const months = items.map((i) => i.dueDate.slice(0, 7)).sort();
  if (months.length === 0) return false;
  const [y, m] = months[0].split('-');
  return months.at(-1)! >= `${Number(y) + 1}-${m}`;
}

/** "octobre (Meriem 212,000, Yassine 342,000), novembre (…)". */
export function coverText(
  groups: readonly LineGroup[],
  nameOf: (studentId: string) => string,
  locale: string,
  withYear = false,
): string {
  const months = new Map<string, string[]>();
  for (const g of groups) {
    const text = `${nameOf(g.studentId)} ${amountText(g.amount)}`.trim();
    months.set(g.month, [...(months.get(g.month) ?? []), text]);
  }
  return listJoin(
    [...months].map(
      ([month, who]) => `${monthName(month, locale, withYear)} (${listJoin(who, locale)})`,
    ),
    locale,
  );
}

/** What a receipt prints and may change later: "Annulé", "Rejeté", "Rendu". */
export const paperOf = (p: Payment) =>
  [
    p.cancellation ? 'CANCELLED' : '',
    ...p.means.map((m) => (m.status === 'REJECTED' || m.status === 'RETURNED' ? m.status : '')),
  ].join('/');
