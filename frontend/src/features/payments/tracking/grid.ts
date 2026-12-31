import { BEFORE } from '@/features/fees/plan';
import { monthOf } from '@/features/fees/student';
import { compareAmounts, editableAmount, isZero, subtractAmounts, sumAmounts } from '@/lib/money';
import type {
  AccountInstallment,
  AccountStudent,
  GridCell,
  GridStudent,
  PaymentGrid,
  SharingLineInput,
} from '../types';

/** Pure model of the payment table (F-106). Amounts stay text: no float, ever. */

/** The column "Avant": late amounts of earlier school years (AC-57), and opening balances (F-110). */
export { BEFORE };

export const cellOf = (row: GridStudent, month: string): GridCell | undefined =>
  row.cells.find((c) => c.month === month);

/** Something is charged and nothing is left: paid, or covered by a cheque. */
export const isSettled = (cell: GridCell) =>
  !!cell.label && compareAmounts(cell.left, '0.000') <= 0;

export const isCovered = (cell: GridCell) => cell.label?.startsWith('COVERED') ?? false;

/** Whole dinars when there are no millimes: `"1234.000"` → "1 234", `"212.500"` → "212,500". */
export const boxAmount = (value: string) =>
  editableAmount(value).replace(/\B(?=(\d{3})+(,|$))/g, '\u00a0');

/** Part already received, from 0 to 100: the width of a line only, amounts are never numbers. */
export const filled = (cell: GridCell) =>
  isZero(cell.total) ? 0 : Math.min(100, (1 - Number(cell.left) / Number(cell.total)) * 100);

// ------------------------------------------------------------------ filters inside the table (AC-59)

/** Letters without accents, and the forms of alef, ya and ta marbuta written the same. */
const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');

export function matches(student: AccountStudent, typed: string): boolean {
  const words = plain(typed).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const { lastNameFr, firstNameFr, lastNameAr, firstNameAr, matricule } = student;
  if (plain(matricule).startsWith(words.join(''))) return true;
  const names = plain([lastNameFr, firstNameFr, lastNameAr, firstNameAr].filter(Boolean).join(' '))
    .split(/[\s'-]+/)
    .filter(Boolean);
  return words.every((w) => names.some((n) => n.startsWith(w)));
}

export type GridFilters = {
  q: string;
  lateOnly: boolean;
  /** A month: only those who have something left in it. */
  unpaid: string;
};
export const NO_FILTERS: GridFilters = { q: '', lateOnly: false, unpaid: '' };

export function visible(row: GridStudent, f: GridFilters): boolean {
  if (f.lateOnly && isZero(row.late)) return false;
  if (f.unpaid) {
    const cell = cellOf(row, f.unpaid);
    if (!cell || !cell.label || isSettled(cell)) return false;
  }
  return matches(row.student, f.q);
}

// ------------------------------------------------------------------ groups and months

/** Students who settled a month, and those who have something to pay in it. */
export function settledIn(rows: readonly GridStudent[], month: string): [number, number] {
  const cells = rows.map((r) => cellOf(r, month)).filter((c) => c?.label);
  return [cells.filter((c) => isSettled(c!)).length, cells.length];
}

export type GridGroup = {
  /** `null`: without a class. */
  id: string | null;
  name: string | null;
  levelShortCode: string | null;
  /** Everybody in the class, whatever the filters. */
  all: GridStudent[];
  rows: GridStudent[];
};

/** By class, in the order of the page; a class without a visible student is left out (AC-45). */
export function groupsOf(
  grid: Pick<PaymentGrid, 'classes'>,
  students: readonly GridStudent[],
  filters: GridFilters,
  /** Shown whatever the filters: paid since the filters were chosen. */
  stay: ReadonlySet<string> = new Set(),
): GridGroup[] {
  const heads = [
    ...grid.classes.map((c) => ({ id: c.id, name: c.name, levelShortCode: c.levelShortCode })),
    { id: null, name: null, levelShortCode: null },
  ];
  return heads
    .map((head) => {
      const all = students.filter((s) => (s.schoolClassId ?? null) === head.id);
      return {
        ...head,
        all,
        rows: all.filter((s) => stay.has(s.student.id) || visible(s, filters)),
      };
    })
    .filter((g) => g.rows.length > 0);
}

/** The month shown first on a phone: today's, or the nearest one of the table. */
export const openingMonth = ({ months, currentMonth }: PaymentGrid): string | null =>
  months.length === 0 ? null : (months.find((m) => m >= currentMonth) ?? months.at(-1)!);

/** The month before, the month and the next one, inside the year (tablet). */
export function threeMonths(months: readonly string[], month: string | null): string[] {
  const at = months.indexOf(month ?? '');
  if (at < 0) return months.slice(0, 3);
  const start = Math.min(Math.max(at - 1, 0), Math.max(months.length - 3, 0));
  return months.slice(start, start + 3);
}

/** An older month still late: the message says so, nothing is blocked (AC-47). */
export const olderLate = (row: GridStudent, month: string): string | null =>
  row.cells.find((c) => c.label === 'LATE' && (c.month === BEFORE || c.month < month))?.month ??
  null;

// ------------------------------------------------------------------ the window of a box

/** Months of the family that can go on the same receipt (AC-50). */
export type PayableMonth = {
  key: string;
  studentId: string;
  /** `before`: late from an earlier school year. */
  month: string;
  installments: AccountInstallment[];
  left: string;
};

/** What is left in the family, by month and child, oldest first. */
export function payableMonths(
  installments: readonly AccountInstallment[],
  yearLabel: string,
): PayableMonth[] {
  const groups = new Map<string, AccountInstallment[]>();
  for (const i of installments) {
    if (isZero(i.left)) continue;
    const earlier = i.academicYearLabel < yearLabel;
    // As in the column "Avant": late amounts only (AC-57).
    if (earlier && i.label !== 'LATE') continue;
    const month = earlier ? BEFORE : monthOf(i);
    const key = `${i.studentId}/${month}`;
    groups.set(key, [...(groups.get(key) ?? []), i]);
  }
  return [...groups]
    .map(([key, items]) => ({
      key,
      studentId: items[0].studentId,
      month: key.slice(key.indexOf('/') + 1),
      installments: items,
      left: sumAmounts(items.map((i) => i.left)),
    }))
    .sort((a, b) => order(a).localeCompare(order(b)));
}
const order = (m: PayableMonth) => (m.month === BEFORE ? '' : m.month);

/** Shares an amount on the installments of these months, oldest due first. */
export function shareOut(months: readonly PayableMonth[], amount: string): SharingLineInput[] {
  let rest = amount;
  const lines: SharingLineInput[] = [];
  const all = months
    .flatMap((m) => m.installments)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  for (const i of all) {
    if (compareAmounts(rest, '0.000') <= 0) break;
    const part = compareAmounts(i.left, rest) < 0 ? i.left : rest;
    lines.push({ installmentId: i.id, amount: part, left: i.left });
    rest = subtractAmounts(rest, part);
  }
  return lines;
}
