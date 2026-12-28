import { describe, expect, it } from 'vitest';
import type { AccountInstallment } from '../payments/types';
import { withEnrollments } from './student';
import type { FamilyFees, Installment } from './types';
import { lateAfter, openingMonth, openStrips, stripMonths, yearStrip } from './year-strip';

const TODAY = '2026-12-23';

const charged = (month: string, over: Partial<Installment> = {}): Installment => ({
  id: `i-${month}`,
  version: 0,
  feeId: 'tui',
  feeNameFr: 'Scolarité',
  kind: 'TUITION',
  periodKey: month,
  startDate: `${month}-01`,
  dueDate: `${month}-05`,
  alreadyDue: false,
  listAmount: '280.000',
  amount: '280.000',
  corrections: [],
  allowedActions: [],
  ...over,
});
const open = (
  studentId: string,
  month: string,
  over: Partial<AccountInstallment> = {},
): AccountInstallment => ({
  id: `${studentId}-${month}`,
  studentId,
  academicYearId: 'y1',
  academicYearLabel: '2026-2027',
  feeNameFr: 'Scolarité',
  kind: 'TUITION',
  periodKey: month,
  dueDate: `${month}-05`,
  amount: '280.000',
  paid: '0.000',
  covered: '0.000',
  left: '280.000',
  ...over,
});

describe('yearStrip', () => {
  it('sums the fees of a month and says how much of it is received', () => {
    const strip = yearStrip(
      [
        charged('2026-11', { paid: '280.000', covered: '0.000', left: '0.000' }),
        charged('2026-12', { paid: '100.000', covered: '0.000', left: '180.000' }),
        charged('2026-12', { id: 'can', amount: '100.000', left: '100.000' }),
        charged('2027-01'),
      ],
      TODAY,
    );
    expect(strip.map((m) => [m.month, m.label, m.total, m.left])).toEqual([
      ['2026-11', 'PAID', '280.000', '0.000'],
      ['2026-12', 'LATE', '380.000', '280.000'],
      ['2027-01', 'UPCOMING', '280.000', '280.000'],
    ]);
    expect(strip.map((m) => Math.round(m.filled))).toEqual([100, 26, 0]);
  });

  it('an amount of zero has no label and no bar', () => {
    const [month] = yearStrip([charged('2027-01', { amount: '0.000', left: '0.000' })], TODAY);
    expect(month).toMatchObject({ label: null, filled: 0 });
  });
});

describe('stripMonths', () => {
  it('covers every month of the children together, over the new year', () => {
    const one = yearStrip([charged('2026-11')], TODAY);
    const two = yearStrip([charged('2027-02')], TODAY);
    expect(stripMonths([one, two])).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']);
    expect(stripMonths([])).toEqual([]);
    expect(stripMonths([[]])).toEqual([]);
  });
});

describe('openingMonth', () => {
  const paid = { paid: '280.000', left: '0.000' };
  it('is the oldest late month, else the current or next one, else the last', () => {
    const pick = (...items: Installment[]) => openingMonth(yearStrip(items, TODAY), TODAY);
    expect(pick(charged('2026-10', paid), charged('2026-11'), charged('2026-12'))).toBe('2026-11');
    expect(pick(charged('2026-11', paid), charged('2027-01'), charged('2027-02'))).toBe('2027-01');
    expect(pick(charged('2026-10', paid), charged('2026-11', paid))).toBe('2026-11');
    expect(pick()).toBeNull();
  });
});

describe('openStrips', () => {
  const list = [
    open('a', '2026-11'),
    open('a', '2026-12'),
    open('b', '2026-12'),
    open('b', '2027-01'),
  ];

  it('starts with what is late and to come, by child', () => {
    const strips = openStrips(list, TODAY, new Map());
    expect(strips.get('a')?.map((m) => m.label)).toEqual(['LATE', 'LATE']);
    expect(strips.get('b')?.map((m) => m.label)).toEqual(['LATE', 'UPCOMING']);
    expect(lateAfter(list, TODAY)).toBe('840.000');
  });

  it('fills the months the payment pays', () => {
    const applied = new Map([
      ['a-2026-11', '280.000'],
      ['a-2026-12', '70.000'],
      ['b-2027-01', '140.500'],
    ]);
    const strips = openStrips(list, TODAY, applied);
    expect(strips.get('a')).toEqual([
      { month: '2026-11', label: 'PAID', total: '280.000', left: '0.000', filled: 100 },
      { month: '2026-12', label: 'LATE', total: '280.000', left: '210.000', filled: 25 },
    ]);
    expect(strips.get('b')?.map((m) => [m.label, m.left])).toEqual([
      ['LATE', '280.000'],
      ['PARTIAL', '139.500'],
    ]);
    expect(lateAfter(list, TODAY, applied)).toBe('490.000');
  });
});

describe('withEnrollments', () => {
  it('gives each child its class, and leaves alone a child of another school', () => {
    const currentEnrollment = {
      enrollmentId: 'n1',
      academicYearLabel: '2026-2027',
      level: {
        id: 'l5',
        catalogLevelId: 'k5',
        shortCode: '5B',
        labelFr: '5ème',
        labelAr: 'الخامسة',
      },
      schoolClass: { id: 'c1', name: '5B2' },
    };
    const establishment = { id: 'e1', nameFr: 'École' };
    const fees = {
      children: [
        { id: 'a', inScope: true, establishment },
        { inScope: false, establishment },
      ],
    } as unknown as FamilyFees;
    const { children } = withEnrollments(fees, [{ id: 'a', currentEnrollment }]);
    expect(children.map((c) => c.currentEnrollment?.schoolClass?.name)).toEqual(['5B2', undefined]);
  });
});
