// @vitest-environment node
import { describe, expect, it } from 'vitest';
import catalog from '../../../e2e/stub/catalog.json';
import { currentYear, defaultYearLabel, usualDates } from './current-year';

const y = (label: string, startDate: string, endDate: string) => ({ label, startDate, endDate });
const Y26 = y('2026-2027', '2026-09-15', '2027-06-30');
const Y25 = y('2025-2026', '2025-09-15', '2026-06-30');
const Y27 = y('2027-2028', '2027-09-15', '2028-06-30');

describe('currentYear (F-101 AC-13)', () => {
  it('the year containing today, else the next one to start, else the most recent', () => {
    expect(currentYear([Y25, Y26, Y27], '2026-12-17')).toBe(Y26);
    expect(currentYear([Y25, Y26, Y27], '2027-06-30')).toBe(Y26);
    expect(currentYear([Y27, Y25], '2026-08-01')).toBe(Y27);
    expect(currentYear([Y25, Y26], '2027-08-01')).toBe(Y26);
    expect(currentYear([], '2026-01-01')).toBeNull();
  });
});

describe('dates of a new year (AC-3a)', () => {
  it('label: the school year containing today, or the first one not taken', () => {
    expect(defaultYearLabel('2026-12-17')).toBe('2026-2027');
    expect(defaultYearLabel('2027-03-01')).toBe('2026-2027');
    expect(defaultYearLabel('2027-07-01')).toBe('2027-2028');
    expect(defaultYearLabel('2026-12-17', ['2026-2027', '2027-2028'])).toBe('2028-2029');
  });

  it('the published calendar of the year, with its terms', () => {
    const usual = usualDates('2026-2027', catalog.schoolYears)!;
    expect(usual.published).toBe(true);
    expect(usual.values.startDate).toBe('2026-09-15');
    expect(usual.values.terms).toEqual([
      { startDate: '2026-09-15', endDate: '2026-12-13' },
      { startDate: '2026-12-28', endDate: '2027-03-14' },
      { startDate: '2027-03-29', endDate: '2027-06-30' },
    ]);
  });

  it('no calendar published: 15 September to 30 June, terms never guessed', () => {
    expect(usualDates('2027-2028', catalog.schoolYears)).toEqual({
      published: false,
      values: {
        label: '2027-2028',
        startDate: '2027-09-15',
        endDate: '2028-06-30',
        terms: Array(3).fill({ startDate: '', endDate: '' }),
      },
    });
    expect(usualDates('2027-2029', [])).toBeNull();
    expect(usualDates('x', [])).toBeNull();
  });
});
