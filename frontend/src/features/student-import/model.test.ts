import { describe, expect, it } from 'vitest';
import {
  type Draft,
  draftOf,
  familiesOf,
  markChanged,
  needsCheck,
  parseBirthDate,
  problemsOf,
  requestOf,
  type Row,
  rowFromIgnored,
  suggestionsFor,
  withoutPhone,
} from './model';
import type { KnownFamily } from './types';

const row = (number: number, over: Partial<Row> = {}): Row => ({
  number,
  original: '',
  firstName: 'ياسين',
  father: 'محمد',
  lastName: 'الزواري',
  gender: 'MALE',
  birthDate: '',
  phone: '+21622456781',
  secondPhone: '',
  address: '',
  uncertain: false,
  excluded: false,
  duplicate: false,
  duplicateOk: false,
  known: null,
  knownPhone: null,
  separated: false,
  joined: null,
  ...over,
});
const KNOWN: KnownFamily = { id: 'f1', visible: true, guardians: [], children: [] };
const draft = (rows: Row[]): Draft => ({
  fileName: 'eleves.xlsx',
  establishmentId: 'e1',
  levelId: '',
  classId: '',
  rows,
  ignored: [],
});
const groups = (rows: Row[]) => familiesOf(rows).map((f) => f.rows.map((r) => r.number));

describe('families (F-109 AC-7)', () => {
  it('same first phone, however typed; without a phone each is alone', () => {
    expect(
      groups([
        row(2),
        row(3, { phone: '22 456 781' }),
        row(4, { phone: '' }),
        row(5, { phone: '' }),
        row(6, { phone: '98220415', secondPhone: '22456781' }),
      ]),
    ).toEqual([[2, 3], [4], [5], [6]]);
  });

  it('separated: a family of its own, whose phone stays with the others', () => {
    const rows = [row(2), row(3, { separated: true })];
    expect(groups(rows)).toEqual([[2], [3]]);
    const { body } = requestOf(draft(rows), false);
    expect(body.families.map((f) => f.guardian?.phone)).toEqual(['+21622456781', null]);
  });

  it('joined by hand, until the other row is left out', () => {
    const alone = row(4, { phone: '', joined: 2 });
    expect(groups([row(2), alone])).toEqual([[2, 4]]);
    expect(groups([row(2, { excluded: true }), alone])).toEqual([[4]]);
  });

  it('proposes the family of the same father, and never applies it', () => {
    const rows = [
      row(2),
      row(3, { phone: '', father: 'محمّد' }),
      row(4, { phone: '', father: 'علي' }),
    ];
    expect(groups(rows)).toEqual([[2], [3], [4]]);
    expect([...suggestionsFor(rows)].map(([n, r]) => [n, r.number])).toEqual([[3, 2]]);
  });
});

describe('rows to check (AC-5, AC-6, AC-8)', () => {
  it('names what blocks a row', () => {
    expect(problemsOf(row(1))).toEqual([]);
    expect(problemsOf(row(1, { father: ' ' }))).toEqual(['father']);
    expect(problemsOf(row(1, { firstName: 'Yassine', phone: '2245' }))).toEqual([
      'arabic',
      'phone',
    ]);
  });

  it('a known family already has its father; not any more once the phone changes', () => {
    const known = { father: '', known: KNOWN, knownPhone: '+21622456781' };
    expect(problemsOf(row(1, known))).toEqual([]);
    expect(problemsOf(row(1, { ...known, phone: '98220415' }))).toEqual(['father']);
  });

  it('a possible duplicate is left out until ticked', () => {
    const duplicate = row(2, { duplicate: true });
    expect(needsCheck(duplicate)).toBe(true);
    expect(groups([duplicate])).toEqual([]);
    const ticked = { ...duplicate, duplicateOk: true };
    expect(needsCheck(ticked)).toBe(false);
    expect(requestOf(draft([ticked]), false).body.families[0].students[0].confirmDuplicate).toBe(
      true,
    );
  });

  it('without a phone: imported all the same', () => {
    expect(withoutPhone(row(2, { phone: '' }))).toBe(true);
    expect(needsCheck(row(2, { phone: '' }))).toBe(false);
  });
});

describe('request (AC-9, AC-10)', () => {
  it('new and known families, second phone, first address found', () => {
    const { body, rowOf } = requestOf(
      {
        ...draft([
          row(2, { secondPhone: '29 118 603' }),
          row(3, { firstName: ' آدم ', address: 'أريانة' }),
          row(4, { phone: '98220415', known: KNOWN, knownPhone: '+21698220415' }),
        ]),
        levelId: 'l1',
      },
      true,
    );
    expect(body.placement).toEqual({ offeredLevelId: 'l1', schoolClassId: null });
    expect(body.confirmOverCapacity).toBe(true);
    expect(body.families[0]).toMatchObject({
      guardian: {
        firstNameAr: 'محمد',
        lastNameAr: 'الزواري',
        phone: '+21622456781',
        secondPhone: '+21629118603',
      },
      addressText: 'أريانة',
      students: [{ firstNameAr: 'ياسين' }, { firstNameAr: 'آدم' }],
    });
    expect(body.families[1]).toEqual({
      existingFamilyId: 'f1',
      students: [expect.objectContaining({ lastNameAr: 'الزواري' })],
    });
    expect(rowOf('families[0].students[1].lastNameAr')).toBe(3);
    expect(rowOf('families[1].existingFamilyId')).toBe(4);
    expect(rowOf('fileName')).toBeNull();
  });

  it('a student saved by someone else meanwhile becomes a possible duplicate', () => {
    const rows = [row(2), row(3, { phone: '' })];
    const { rowOf } = requestOf(draft(rows), false);
    const marked = markChanged(
      rows,
      { 'families[1].students[0]': 'student.possibleDuplicate' },
      rowOf,
    );
    expect(marked.map((r) => r.duplicate)).toEqual([false, true]);
  });
});

describe('reading', () => {
  it('keeps the first two phones and the known family of the first', () => {
    const { rows } = draftOf(
      {
        fileName: 'x.xlsx',
        ignoredRows: [],
        rows: [
          {
            rowNumber: 2,
            originalName: 'فرح السعيدي',
            firstNameAr: 'فرح',
            fatherNameAr: null,
            lastNameAr: 'السعيدي',
            nameUncertain: true,
            phones: ['+21622456781', '2911', '+21655604118'],
            knownFamily: KNOWN,
          },
        ],
      },
      { establishmentId: 'e1', levelId: '', classId: '' },
    );
    expect(rows[0]).toMatchObject({
      father: '',
      secondPhone: '2911',
      knownPhone: '+21622456781',
      uncertain: true,
    });
    expect(problemsOf(rows[0])).toEqual(['secondPhone']);
  });

  it('a line taken back is split in three and checked', () => {
    expect(rowFromIgnored({ number: 9, text: ' لينا سامي  الشعري ' })).toMatchObject({
      firstName: 'لينا',
      father: 'سامي',
      lastName: 'الشعري',
      uncertain: true,
    });
  });
});

describe('birth date (IMP-008)', () => {
  const today = '2026-12-29';
  it.each([
    ['05/09/2018', '2018-09-05'],
    [' 5-9-2018 ', '2018-09-05'],
    ['29/12/2026', '2026-12-29'],
    ['29/12/1996', '1996-12-29'],
  ])('%s → %s', (typed, iso) => {
    expect(parseBirthDate(typed, today)).toBe(iso);
  });

  it.each(['31/02/2017', '30/12/2026', '28/12/1996', '09/2018', '05/09/18', '2018', '05/13/2018'])(
    '%s is refused',
    (typed) => expect(parseBirthDate(typed, today)).toBeNull(),
  );

  it('a wrong one blocks the row; an empty one is saved without a date', () => {
    expect(problemsOf(row(2, { birthDate: '31/02/2017' }))).toEqual(['birthDate']);
    expect(problemsOf(row(2))).toEqual([]);
    const sent = requestOf(draft([row(2, { birthDate: '5/9/2018' }), row(3)]), false).body;
    expect(sent.families[0].students.map((s) => s.birthDate)).toEqual(['2018-09-05', null]);
  });
});
