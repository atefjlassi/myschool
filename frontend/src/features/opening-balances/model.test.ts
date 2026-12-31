import { describe, expect, it } from 'vitest';
import cases from '../../../../docs/testing/opening-balances.json';
import { balanceOf } from './calculation';
import {
  draftOf,
  figuresOf,
  groupOf,
  type Line,
  resultOf,
  todosOf,
  toSave,
  doubles,
} from './draft';
import { errorOf, isChanged, rowOf, typedOf } from './typed';
import type { FilePreview, FileRow, OpeningBalanceStudent } from './types';

const student = (id: string) => ({
  id,
  matricule: id,
  lastNameFr: 'Ayari',
  firstNameFr: 'Yasmine',
});
const BY = { userId: 'u1', displayName: 'Salma B.' };
const saved = (kind: 'OWED' | 'PAID_AHEAD', amount: string) => ({
  kind,
  amount,
  recordedAt: '2026-12-31T09:00:00Z',
  recordedBy: BY,
});

describe('calculation of a line (F-110 AC-26), the same cases as the backend', () => {
  it.each(cases.cases.map((c) => [c.name, c] as const))('%s', (_, c) => {
    expect(balanceOf(c)).toEqual(c.kind ? { kind: c.kind, amount: c.amount } : null);
  });
});

describe('typed by hand (AC-2, AC-3)', () => {
  const row: OpeningBalanceStudent = { student: student('s1'), version: null, balance: null };
  const known: OpeningBalanceStudent = { ...row, version: 3, balance: saved('OWED', '560.000') };

  it.each([
    [{ owed: '560', ahead: '280' }, 'both'],
    [{ owed: '', ahead: '84O' }, 'ahead'],
    [{ owed: '-5', ahead: '' }, 'owed'],
    [{ owed: '1,2345', ahead: '' }, 'owed'],
    [{ owed: '280,5', ahead: '' }, null],
    [{ owed: '280', ahead: '0' }, null],
    [{ owed: '', ahead: ' ' }, null],
  ] as const)('%o: %s', (typed, error) => {
    expect(errorOf(typed)).toBe(error);
  });

  it('sends what changed only, with the version that was read', () => {
    expect(rowOf(row, { owed: '', ahead: '' })).toBeNull();
    expect(rowOf(row, { owed: '280,5', ahead: '' })).toEqual({
      studentId: 's1',
      version: null,
      kind: 'OWED',
      amount: '280.500',
    });
    expect(typedOf(known.balance)).toEqual({ owed: '560', ahead: '' });
    expect(rowOf(known, { owed: '560,000', ahead: '' })).toBeNull();
    // Emptied: removed.
    expect(rowOf(known, { owed: '', ahead: '' })).toEqual({
      studentId: 's1',
      version: 3,
      kind: null,
      amount: null,
    });
    expect(isChanged(known, { owed: 'x', ahead: '' })).toBe(true);
  });
});

describe('check of the file (AC-27 to AC-30)', () => {
  const file = (over: Partial<FileRow>): FileRow => ({
    line: 3,
    matricule: 's1',
    name: 'Ayari Yasmine',
    student: student('s1'),
    problems: [],
    empty: false,
    monthly: '280.000',
    months: [
      { month: '2026-11', counts: true, received: '280.000' },
      { month: '2026-12', counts: true, received: null },
    ],
    otherOwed: null,
    paidAhead: null,
    unreadable: [],
    kind: 'OWED',
    amount: '280.000',
    version: null,
    current: null,
    ...over,
  });
  const lines = (...rows: Array<Partial<FileRow>>): Line[] =>
    draftOf(
      {
        fileName: 'x.xlsx',
        firstMonth: '2027-01',
        rows: rows.map((r, i) => file({ line: i + 3, ...r })),
      } satisfies FilePreview,
      'e1',
    ).lines;
  const groups = (all: readonly Line[]) => all.map((l) => groupOf(l, doubles(all)));
  const nothing = {
    empty: true,
    months: [{ month: '2026-12', counts: true, received: null }],
    kind: null,
    amount: null,
  };

  it('gives the balance the API gave', () => {
    const [line] = lines({});
    expect(resultOf(line)).toEqual({ kind: 'OWED', amount: '280.000' });
    expect(toSave([line])[0].row).toEqual({
      studentId: 's1',
      version: null,
      kind: 'OWED',
      amount: '280.000',
    });
  });

  it('an amount that cannot be read stops the save until it is corrected', () => {
    const [line] = lines({
      problems: ['AMOUNT'],
      months: [{ month: '2026-12', counts: true, received: null, unreadable: '28O' }],
    });
    expect(groups([line])).toEqual(['fix']);
    expect(todosOf([line])).toEqual([{ line, what: 'AMOUNT' }]);
    const corrected = {
      ...line,
      cells: line.cells.map((c) => (c.unreadable ? { ...c, text: '280' } : c)),
    };
    expect(todosOf([corrected])).toEqual([]);
    expect(resultOf(corrected)).toBeNull();
    // An erased price is a mistake too.
    const [noPrice] = lines({ monthly: null, unreadable: [{ column: 'MONTHLY', text: '' }] });
    expect(groups([noPrice])).toEqual(['fix']);
  });

  it('unknown, twice and another name: corrected, or left out', () => {
    const all = lines(
      { student: null, matricule: '999', problems: ['UNKNOWN_STUDENT'] },
      { problems: ['STUDENT_TWICE'] },
      { problems: ['STUDENT_TWICE'] },
      { student: student('s2'), problems: ['OTHER_NAME'] },
    );
    expect(todosOf(all).map((t) => t.what)).toEqual([
      'UNKNOWN_STUDENT',
      'STUDENT_TWICE',
      'STUDENT_TWICE',
      'OTHER_NAME',
    ]);
    const answered = all.map((l, i) => ({ ...l, leftOut: i < 2, nameOk: i === 3 }));
    expect(todosOf(answered)).toEqual([]);
    expect(toSave(answered).map((r) => r.line.number)).toEqual([5, 6]);
  });

  it('an empty line asks for an answer, never left out silently', () => {
    const [line] = lines(nothing);
    expect(groups([line])).toEqual(['empty']);
    expect(todosOf([line]).map((t) => t.what)).toEqual(['ANSWER']);
    expect(toSave([{ ...line, answer: 'UP_TO_DATE' }])).toEqual([]);
    const paidNothing = { ...line, answer: 'NOTHING_PAID' as const };
    expect(groups([paidNothing])).toEqual(['empty']);
    expect(toSave([paidNothing])[0].row).toMatchObject({ kind: 'OWED', amount: '280.000' });
  });

  it('a saved balance stays unless the user ticks; the same file twice changes nothing', () => {
    const [other] = lines({ version: 2, current: saved('OWED', '100.000') });
    expect(groups([other])).toEqual(['existing']);
    expect(todosOf([other])).toEqual([]);
    expect(toSave([other])).toEqual([]);
    expect(toSave([{ ...other, replace: true }])[0].row).toMatchObject({
      version: 2,
      amount: '280.000',
    });
    const [same] = lines({ version: 2, current: saved('OWED', '280.000') });
    expect(groups([same])).toEqual(['ready']);
    expect(toSave([same])).toEqual([]);
    // Up to date in the file: replacing removes.
    const [paid] = lines({
      version: 2,
      current: saved('OWED', '280.000'),
      months: [{ month: '2026-12', counts: true, received: '280.000' }],
    });
    expect(toSave([{ ...paid, replace: true }])[0].row).toMatchObject({ kind: null, amount: null });
    // Nothing written: it stays, and the line says so.
    const [empty] = lines({ ...nothing, version: 2, current: saved('OWED', '280.000') });
    expect(groups([empty])).toEqual(['existing']);
    expect(toSave([{ ...empty, replace: true }])).toEqual([]);
  });

  it('counts the students of each result', () => {
    const all = lines(
      {},
      { student: student('s2'), paidAhead: '900.000' },
      { student: student('s3'), months: [], monthly: '280.000' },
      { student: student('s4'), ...nothing },
      { student: student('s5'), current: saved('PAID_AHEAD', '40.000'), version: 0 },
    );
    expect(figuresOf(all)).toEqual({
      owed: ['280.000'],
      ahead: ['620.000', '40.000'],
      upToDate: 1,
      open: 1,
    });
  });
});
