import { describe, expect, it, vi } from 'vitest';
import feeMonths from '../../../../../docs/testing/fee-months.json';
import { installment, MERIEM, OCTOBER_M, YASSINE } from '../../../../test/payment-fixtures';
import { cell, grid, LEVEL, meriem, nour, row } from '../../../../test/tracking-fixtures';
import { monthOf } from '@/features/fees/student';
import { paymentsTab } from '../data';
import { chequeParams, gridParams, lateParams } from '../links';
import type { PaymentMeansAction } from '../types';
import { actionTo, paperState } from './components/PaperPanel';
import { chequeFilters, gridPlace, lateFilters, lateQuery } from './filters';
import {
  boxAmount,
  filled,
  groupsOf,
  isSettled,
  matches,
  NO_FILTERS,
  olderLate,
  openingMonth,
  payableMonths,
  settledIn,
  shareOut,
  threeMonths,
} from './grid';

vi.mock('@/features/students/data', () => ({ requireStudentsAccess: vi.fn(), READ_ROLES: [] }));

const ids = (filters: Partial<typeof NO_FILTERS>) =>
  groupsOf(grid(), grid().students, { ...NO_FILTERS, ...filters }).flatMap((g) =>
    g.rows.map((r) => r.student.matricule),
  );

describe('model of the payment table (F-106)', () => {
  it.each(feeMonths.cases)('AC-46, same month as the server: $name', (c) => {
    expect(monthOf(c)).toBe(c.month);
  });

  it('AC-45: groups by class, "Sans classe" last, a class without anybody left out', () => {
    const groups = groupsOf(grid(), grid().students, NO_FILTERS);
    expect(groups.map((g) => [g.name, g.rows.length])).toEqual([
      ['7ème A', 2],
      [null, 1],
    ]);
    expect(settledIn(groups[0].all, '2026-12')).toEqual([1, 2]);
    // Nothing charged: not counted.
    expect(settledIn(groups[1].all, '2026-12')).toEqual([0, 0]);
  });

  it('AC-45: the number of the group does not follow the filters', () => {
    const [group] = groupsOf(grid(), grid().students, { ...NO_FILTERS, lateOnly: true });
    expect(group.rows).toHaveLength(1);
    expect(group.all).toHaveLength(2);
  });

  it('AC-59: late only, one month not paid, name or matricule; together', () => {
    expect(ids({ lateOnly: true })).toEqual(['00131']);
    expect(ids({ unpaid: '2026-12' })).toEqual(['00131']);
    // Covered by a cheque: nothing left.
    expect(ids({ unpaid: '2027-01' })).toEqual([]);
    expect(ids({ q: '0013' })).toEqual(['00131', '00132']);
    expect(ids({ q: 'ben yas' })).toEqual(['00132']);
    expect(ids({ q: 'ben yas', lateOnly: true })).toEqual([]);
  });

  it('AC-59: search without accents, and with the Arabic letters written in several ways', () => {
    expect(matches(nour, 'elleuch')).toBe(true);
    expect(matches(nour, 'ELLEUCH nour')).toBe(true);
    expect(matches(nour, 'نور')).toBe(true);
    expect(matches({ ...nour, firstNameAr: 'أسماء' }, 'اسماء')).toBe(true);
    expect(matches(nour, 'euch')).toBe(false);
    expect(matches(meriem, '  ')).toBe(true);
  });

  it('AC-47: the oldest month still late, before the one paid', () => {
    expect(olderLate(row(), '2026-12')).toBe('2026-11');
    expect(olderLate(row(), '2026-11')).toBeNull();
    const before = row({ cells: [cell('before', '90.000', '90.000', 'LATE'), ...row().cells] });
    expect(olderLate(before, '2026-10')).toBe('before');
  });

  it('AC-46: settled, the part received, and the amount in the box', () => {
    const covered = cell('2026-10', '280.000', '0.000', 'COVERED_BY_CHEQUE', '280.000');
    expect(isSettled(covered)).toBe(true);
    expect(isSettled(cell('2026-10', '0.000', '0.000', null))).toBe(false);
    expect(filled(cell('2026-10', '280.000', '70.000', 'LATE'))).toBeCloseTo(75);
    expect(boxAmount('1234.000')).toBe('1\u00a0234');
    expect(boxAmount('212.500')).toBe('212,500');
  });

  it('AC-60: the month of the phone and the three months of a tablet', () => {
    expect(openingMonth(grid())).toBe('2026-12');
    expect(openingMonth(grid({ currentMonth: '2027-08' }))).toBe('2027-01');
    expect(openingMonth(grid({ currentMonth: '2026-07' }))).toBe('2026-10');
    expect(openingMonth(grid({ months: [] }))).toBeNull();
    const { months } = grid();
    expect(threeMonths(months, '2026-11')).toEqual(['2026-10', '2026-11', '2026-12']);
    expect(threeMonths(months, '2027-01')).toEqual(['2026-11', '2026-12', '2027-01']);
    expect(threeMonths(months, '2026-10')).toEqual(['2026-10', '2026-11', '2026-12']);
  });

  it('AC-50: months of the family that can go on the same receipt; the oldest is paid first', () => {
    const old = installment(9, '2026-04', YASSINE, '90.000', { academicYearLabel: '2025-2026' });
    const service = installment(8, '2026-10', MERIEM, '45.500', { dueDate: '2026-10-20' });
    const later = installment(6, '2026-05', YASSINE, '90.000', {
      academicYearLabel: '2025-2026',
      label: 'UPCOMING',
    });
    const paid = installment(7, '2026-11', MERIEM, '280.000', { left: '0.000' });
    const months = payableMonths([service, OCTOBER_M, old, later, paid], '2026-2027');
    expect(months.map((m) => [m.month, m.studentId, m.left])).toEqual([
      ['before', YASSINE, '90.000'],
      ['2026-10', MERIEM, '257.500'],
    ]);
    expect(shareOut(months, '310.250')).toEqual([
      { installmentId: old.id, amount: '90.000', left: '90.000' },
      { installmentId: OCTOBER_M.id, amount: '212.000', left: '212.000' },
      { installmentId: service.id, amount: '8.250', left: '45.500' },
    ]);
  });
});

describe('states of a cheque in the window (F-106 AC-51, AC-27)', () => {
  const ALL: PaymentMeansAction[] = [
    'CLEAR',
    'REJECT',
    'RETURN',
    'PUT_BACK',
    'DEPOSIT',
    'UNDO_DEPOSIT',
  ];
  const at = (status: string, depositedOn: string | null = null, allowedActions = ALL) => ({
    status,
    depositedOn,
    allowedActions,
  });

  it('deposited is a date on a received cheque', () => {
    expect(paperState(at('RECEIVED'))).toBe('RECEIVED');
    expect(paperState(at('RECEIVED', '2026-12-20'))).toBe('DEPOSITED');
    expect(paperState(at('CLEARED', '2026-12-20'))).toBe('CLEARED');
  });

  it.each([
    ['RECEIVED', null, 'DEPOSITED', 'DEPOSIT'],
    ['RECEIVED', null, 'CLEARED', 'CLEAR'],
    ['RECEIVED', null, 'RETURNED', 'RETURN'],
    ['RECEIVED', '2026-12-20', 'RECEIVED', 'UNDO_DEPOSIT'],
    ['RECEIVED', '2026-12-20', 'REJECTED', 'REJECT'],
    ['RECEIVED', '2026-12-20', 'RETURNED', null],
    ['REJECTED', '2026-12-20', 'DEPOSITED', 'PUT_BACK'],
    ['REJECTED', '2026-12-20', 'RECEIVED', null],
    ['REJECTED', null, 'RECEIVED', 'PUT_BACK'],
    ['CLEARED', null, 'REJECTED', null],
  ] as const)('%s (deposited %s) to %s: %s', (status, depositedOn, to, action) => {
    expect(actionTo(to, at(status, depositedOn))).toBe(action);
  });

  it('nothing the server does not allow', () => {
    expect(actionTo('CLEARED', at('RECEIVED', null, []))).toBeNull();
  });
});

describe('tabs, filters and links (F-106 AC-13, AC-20)', () => {
  it('"Paiements" opens on the table; an old link with a filter still opens the list', () => {
    expect(paymentsTab({})).toBe('grid');
    expect(paymentsTab({ tab: 'late' })).toBe('late');
    expect(paymentsTab({ tab: 'nope' })).toBe('grid');
    expect(paymentsTab({ status: 'TO_CASH' })).toBe('payments');
    expect(paymentsTab({ tab: 'cheques', from: '2026-12-01' })).toBe('cheques');
  });

  it('a filter goes to the URL and comes back the same', () => {
    const late = lateFilters({
      level: LEVEL,
      late: 'OVER_60',
      situation: 'rejected',
      sort: 'oldest',
      page: '2',
    });
    expect(lateFilters({ ...lateParams('e', late), page: '2' })).toEqual(late);
    expect(lateQuery(late)).toMatchObject({ offeredLevelId: LEVEL, rejectedCheque: true });
    const cheques = chequeFilters({
      group: 'DEPOSITED',
      method: 'CHEQUE',
      bank: 'STB',
      from: '2026-12-01',
    });
    expect(chequeFilters(chequeParams('e', cheques))).toEqual(cheques);
    expect(gridPlace(gridParams('e', { level: LEVEL }))).toMatchObject({ level: LEVEL });
  });

  it('what is wrong in the URL is left out', () => {
    expect(lateFilters({ level: 'x', late: 'ALL', situation: '1', page: '-1' })).toEqual({
      sort: 'late,desc',
      page: 0,
    });
    expect(chequeFilters({ group: 'x', method: 'CASH', from: '2026-13-40', bank: ' ' })).toEqual({
      group: 'TO_DEPOSIT',
      page: 0,
    });
  });
});
