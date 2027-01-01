import { describe, expect, it } from 'vitest';
import {
  parseCoefficient,
  sameCoefficient,
  showCoefficient,
  totalCoefficient,
} from './coefficient';
import {
  changeCount,
  changedRows,
  differences,
  inputOf,
  isReordered,
  moved,
  newRow,
  onTopOf,
  type Row,
  rowsOf,
  totalOf,
} from './level-form';
import type { LevelSubjects } from './types';

describe('coefficients (AC-7)', () => {
  it.each([
    ['1,5', '1.5'],
    ['1.5', '1.5'],
    [' 4 ', '4'],
    ['0,01', '0.01'],
    ['20', '20'],
    ['20,00', '20.00'],
    ['', null],
  ])('%s is taken as %s', (typed, value) => expect(parseCoefficient(typed)).toBe(value));

  it.each(['0', '0,00', '20,01', '25', '1,555', '-1', '1,', ',5', 'a', '1 5'])(
    '%s is refused',
    (typed) => expect(parseCoefficient(typed)).toBeUndefined(),
  );

  it('shows a comma, compares and adds without floating numbers', () => {
    expect(showCoefficient('2.5')).toBe('2,5');
    expect(showCoefficient(null)).toBe('');
    expect(sameCoefficient('2', '2.00')).toBe(true);
    expect(sameCoefficient(null, '2')).toBe(false);
    expect(totalCoefficient(['0.1', '0.2', null, '4'])).toBe('4,3');
    expect(totalCoefficient(['1.25', '1.25'])).toBe('2,5');
    expect(totalCoefficient([])).toBe('0');
  });
});

const line = (n: number, coefficient: string | null, counted = true, teacherCount = 0) => ({
  id: `ls${n}`,
  subjectId: `s${n}`,
  names: { nameFr: `Matière ${n}`, nameAr: `مادة ${n}` },
  counted,
  coefficient,
  teacherCount,
});
const level = (subjects: LevelSubjects['subjects'], version = 3): LevelSubjects => ({
  level: { id: 'l', catalogLevelId: 'c', labelFr: '7ème', labelAr: 'السابعة', shortCode: '7B' },
  version,
  academicYearLabel: '2026-2027',
  open: true,
  classNames: [],
  state: 'COMPLETE',
  coefficientTotal: '0',
  subjects,
});
const BASE = level([line(1, '4'), line(2, '1.5', true, 2), line(3, null, false)]);
const change = (rows: Row[], id: string, to: Partial<Row>) =>
  rows.map((r) => (r.subjectId === id ? { ...r, ...to } : r));

describe('the list of a level', () => {
  it('nothing typed: nothing changed, also when 4 is typed as 4,00', () => {
    const rows = rowsOf(BASE);
    expect(changeCount(BASE, rows)).toBe(0);
    expect(changeCount(BASE, change(rows, 's1', { coefficient: '4,00' }))).toBe(0);
    expect(totalOf(rows)).toBe('5,5');
  });

  it('counts a changed line once, and a new order once', () => {
    const rows = moved(change(rowsOf(BASE), 's1', { coefficient: '3' }), 's1', 1);
    expect([...changedRows(BASE, rows)]).toEqual(['s1']);
    expect(isReordered(BASE, rows)).toBe(true);
    expect(changeCount(BASE, rows)).toBe(2);
  });

  it('a line added or taken out is a change, not another order', () => {
    const rows = [
      ...change(rowsOf(BASE), 's1', { gone: true }),
      newRow('s9', { nameFr: 'Échecs', nameAr: 'الشطرنج' }, false),
    ];
    expect([...changedRows(BASE, rows)]).toEqual(['s1', 's9']);
    expect(isReordered(BASE, rows)).toBe(false);
    expect(totalOf(rows)).toBe('1,5');
  });

  it('does not move past the ends', () => {
    const ids = (rows: Row[]) => rows.map((r) => r.subjectId).join();
    expect(ids(moved(rowsOf(BASE), 's1', -1))).toBe('s1,s2,s3');
    expect(ids(moved(rowsOf(BASE), 's3', 1))).toBe('s1,s2,s3');
    expect(ids(moved(rowsOf(BASE), 's3', -1))).toBe('s1,s3,s2');
  });

  it('sends the lines in order; what was unticked has no coefficient; confirmed removals by id', () => {
    const rows = change(change(rowsOf(BASE), 's2', { gone: true }), 's1', { counted: false });
    expect(inputOf(3, rows)).toEqual({
      version: 3,
      subjects: [
        { subjectId: 's1', counted: false, coefficient: null },
        { subjectId: 's3', counted: false, coefficient: null },
      ],
      confirmedWithdrawals: ['ls2'],
    });
    // Nobody has it: nothing to confirm.
    expect(inputOf(3, change(rowsOf(BASE), 's1', { gone: true })).confirmedWithdrawals).toEqual([]);
  });
});

describe('somebody else saved in the meantime (AC-10)', () => {
  // They changed 1, removed 3 and added 4.
  const FRESH = level([line(1, '2'), line(2, '1.5', true, 2), line(4, '1')], 4);

  it('names the lines that do not agree, not what they added', () => {
    const mine = change(rowsOf(BASE), 's2', { coefficient: '5' });
    expect(
      differences(FRESH, mine).map((d) => [d.subjectId, d.saved, d.mine?.coefficient]),
    ).toEqual([
      ['s1', { counted: true, coefficient: '2' }, '4'],
      ['s2', { counted: true, coefficient: '1.5' }, '5'],
      ['s3', null, ''],
    ]);
  });

  it('keeping what is typed keeps what they added, and does not lose anything typed', () => {
    const mine = change(rowsOf(BASE), 's2', { coefficient: '5' });
    const rows = onTopOf(FRESH, mine);
    expect(rows.map((r) => [r.subjectId, r.id, r.coefficient])).toEqual([
      ['s1', 'ls1', '4'],
      ['s2', 'ls2', '5'],
      ['s3', null, ''],
      ['s4', 'ls4', '1'],
    ]);
    expect(inputOf(FRESH.version, rows).version).toBe(4);
  });

  it.each([
    ['nobody had it, one teacher has it now', 's1', 1, false],
    ['two teachers had it, a third one has it now', 's2', 3, false],
    ['the two teachers who were named still have it', 's2', 2, true],
    ['nobody has it any more', 's2', 0, true],
  ])('a line taken out: %s', (_, id, teachers, gone) => {
    const fresh = level(
      BASE.subjects.map((s) => (s.subjectId === id ? { ...s, teacherCount: teachers } : s)),
      4,
    );
    const rows = onTopOf(fresh, change(rowsOf(BASE), id, { gone: true }));
    expect(rows.find((r) => r.subjectId === id)).toMatchObject({ teachers, gone });
  });

  it('a line taken out by both of us is not a question', () => {
    const mine = change(rowsOf(BASE), 's3', { gone: true });
    expect(differences(FRESH, mine).map((d) => d.subjectId)).toEqual(['s1']);
    expect(onTopOf(FRESH, mine).map((r) => r.subjectId)).toEqual(['s1', 's2', 's4']);
  });
});
