import { editableAmount, isZero, parseAmount } from '@/lib/money';
import { type Balance, balanceOf, NOT_CONCERNED } from './calculation';
import type { FilePreview, FileRow, OpeningBalanceRow } from './types';

/**
 * State of the check of an Excel file (F-110 AC-27 to AC-30, ADR-0016): the lines live in this browser tab until
 * they are saved. The rules, without React: what blocks a line, what a line gives, what is sent.
 */
export type Cell = {
  /** `2026-09`, `monthly`, `otherOwed` or `paidAhead`. */
  key: string;
  /** As typed; `-` = not for this student. */
  text: string;
  /** It was not an amount in the file: the page shows it to correct. */
  unreadable: boolean;
};

export type Line = {
  number: number;
  matricule: string;
  name: string;
  student: FileRow['student'];
  version: number | null;
  current: FileRow['current'];
  otherName: boolean;
  /** "C'est bien cet élève." */
  nameOk: boolean;
  empty: boolean;
  /** For an empty line (AC-29). */
  answer: 'UP_TO_DATE' | 'NOTHING_PAID' | null;
  /** Replaces the saved balance (AC-30). */
  replace: boolean;
  leftOut: boolean;
  cells: Cell[];
};

export type Draft = {
  fileName: string;
  establishmentId: string;
  firstMonth: string;
  lines: Line[];
};

const FIXED = { monthly: 'MONTHLY', otherOwed: 'OTHER_OWED', paidAhead: 'PAID_AHEAD' } as const;
type Fixed = keyof typeof FIXED;

export function draftOf(preview: FilePreview, establishmentId: string): Draft {
  return {
    fileName: preview.fileName,
    establishmentId,
    firstMonth: preview.firstMonth,
    lines: preview.rows.map((row) => {
      const fixed = (key: Fixed): Cell => {
        const wrong = row.unreadable.find((c) => c.column === FIXED[key]);
        return {
          key,
          text: wrong ? wrong.text : row[key] ? editableAmount(row[key]) : '',
          unreadable: !!wrong,
        };
      };
      return {
        number: row.line,
        matricule: row.matricule,
        name: row.name,
        student: row.student ?? null,
        version: row.version ?? null,
        current: row.current ?? null,
        otherName: row.problems.includes('OTHER_NAME'),
        nameOk: false,
        empty: row.empty,
        answer: null,
        replace: false,
        leftOut: false,
        cells: [
          fixed('monthly'),
          ...row.months.map((m) => ({
            key: m.month,
            text: !m.counts
              ? NOT_CONCERNED
              : (m.unreadable ?? (m.received ? editableAmount(m.received) : '')),
            unreadable: !!m.unreadable,
          })),
          fixed('otherOwed'),
          fixed('paidAhead'),
        ],
      };
    }),
  };
}

const isMonth = (cell: Cell) => /^\d{4}-\d{2}$/.test(cell.key);

/** An empty month, or another empty amount, is nothing; an empty price is a mistake. */
export function isReadable(cell: Cell): boolean {
  const text = cell.text.trim();
  if (text === '') return cell.key !== 'monthly';
  if (text === NOT_CONCERNED) return isMonth(cell);
  return parseAmount(text) !== null;
}

export type Problem = 'UNKNOWN_STUDENT' | 'STUDENT_TWICE' | 'OTHER_NAME' | 'AMOUNT';

/** Matricules that two lines still use. */
export function doubles(lines: readonly Line[]): Set<string> {
  const seen = new Set<string>();
  const twice = new Set<string>();
  for (const line of lines) {
    if (line.leftOut || !line.student) continue;
    if (seen.has(line.student.id)) twice.add(line.student.id);
    seen.add(line.student.id);
  }
  return twice;
}

/** AC-28: what must be corrected, or the line left out. */
export function problemsOf(line: Line, twice: ReadonlySet<string>): Problem[] {
  if (line.leftOut) return [];
  if (!line.student) return ['UNKNOWN_STUDENT'];
  const problems: Problem[] = [];
  if (twice.has(line.student.id)) problems.push('STUDENT_TWICE');
  if (line.otherName && !line.nameOk) problems.push('OTHER_NAME');
  if (line.cells.some((c) => !isReadable(c))) problems.push('AMOUNT');
  return problems;
}

/** What the line gives; `undefined` when it cannot be known yet. */
export function resultOf(line: Line): Balance | undefined {
  if (line.cells.some((c) => !isReadable(c))) return undefined;
  if (line.empty && line.answer !== 'NOTHING_PAID') {
    return line.answer === 'UP_TO_DATE' ? null : undefined;
  }
  const amount = (key: Fixed) => parseAmount(line.cells.find((c) => c.key === key)!.text);
  return balanceOf({
    monthly: amount('monthly')!,
    months: line.cells
      .filter(isMonth)
      .map((c) => (c.text.trim() === NOT_CONCERNED ? NOT_CONCERNED : parseAmount(c.text))),
    otherOwed: amount('otherOwed'),
    paidAhead: amount('paidAhead'),
  });
}

/** The pieces of "4 × 280 − 560 reçus". */
export function calculationOf(line: Line) {
  const months = line.cells.filter(isMonth).filter((c) => c.text.trim() !== NOT_CONCERNED);
  const amount = (key: Fixed) => parseAmount(line.cells.find((c) => c.key === key)!.text);
  return {
    months: months.length,
    monthly: amount('monthly') ?? '0.000',
    received: months.map((c) => parseAmount(c.text) ?? '0.000'),
    otherOwed: amount('otherOwed'),
    paidAhead: amount('paidAhead'),
  };
}

const same = (a: Balance, b: Line['current']) =>
  (a?.kind ?? null) === (b?.kind ?? null) && (a?.amount ?? null) === (b?.amount ?? null);

export type Group = 'fix' | 'empty' | 'existing' | 'ready' | 'leftOut';

/** Where a line is shown. An empty line stays in its place once it is answered. */
export function groupOf(line: Line, twice: ReadonlySet<string>): Group {
  if (line.leftOut) return 'leftOut';
  if (problemsOf(line, twice).length > 0) return 'fix';
  if (line.current) {
    // Nothing filled in: the saved balance stays, and the page says so.
    if (line.empty) return 'existing';
    return same(resultOf(line) ?? null, line.current) ? 'ready' : 'existing';
  }
  return line.empty ? 'empty' : 'ready';
}

export type Todo = { line: Line; what: Problem | 'ANSWER' };

/** Everything that stops "Enregistrer" (AC-28, AC-29). */
export function todosOf(lines: readonly Line[]): Todo[] {
  const twice = doubles(lines);
  return lines.flatMap((line): Todo[] => {
    const [problem] = problemsOf(line, twice);
    if (problem) return [{ line, what: problem }];
    return groupOf(line, twice) === 'empty' && line.answer === null
      ? [{ line, what: 'ANSWER' }]
      : [];
  });
}

/** The lines that change something, once nothing is left to do. */
export function toSave(lines: readonly Line[]): Array<{ line: Line; row: OpeningBalanceRow }> {
  const twice = doubles(lines);
  return lines.flatMap((line) => {
    const group = groupOf(line, twice);
    if (group === 'leftOut' || group === 'fix' || !line.student) return [];
    if (group === 'existing' && (!line.replace || line.empty)) return [];
    const result = resultOf(line);
    if (result === undefined || same(result, line.current)) return [];
    return [
      {
        line,
        row: {
          studentId: line.student.id,
          version: line.version,
          kind: result?.kind ?? null,
          amount: result?.amount ?? null,
        },
      },
    ];
  });
}

/** Of the four figures of the check: students, and their amounts for the OWNER (AC-22). */
export function figuresOf(lines: readonly Line[]) {
  const twice = doubles(lines);
  const figures = { owed: [] as string[], ahead: [] as string[], upToDate: 0, open: 0 };
  for (const line of lines) {
    const group = groupOf(line, twice);
    if (group === 'leftOut') continue;
    const kept = group === 'existing' && (!line.replace || line.empty);
    const result = kept ? (line.current ?? null) : group === 'fix' ? undefined : resultOf(line);
    if (result === undefined) figures.open++;
    else if (!result || isZero(result.amount)) figures.upToDate++;
    else (result.kind === 'OWED' ? figures.owed : figures.ahead).push(result.amount);
  }
  return figures;
}
