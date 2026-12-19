// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { currentYear, defaultYearDates, defaultYearLabel } from './current-year';

const y = (label: string, startDate: string, endDate: string) => ({ label, startDate, endDate });
const Y26 = y('2026-2027', '2026-09-15', '2027-06-30');
const Y25 = y('2025-2026', '2025-09-15', '2026-06-30');
const Y27 = y('2027-2028', '2027-09-15', '2028-06-30');

describe('currentYear (design §6.2)', () => {
  it('the year containing today, else the latest started, else the earliest future', () => {
    expect(currentYear([Y25, Y26, Y27], '2026-12-17')).toBe(Y26);
    expect(currentYear([Y25, Y27], '2026-08-01')).toBe(Y25);
    expect(currentYear([Y27, Y26], '2026-01-01')).toBe(Y26);
    expect(currentYear([], '2026-01-01')).toBeNull();
  });

  it('defaults: label of the school year containing today, 15 Sept → 30 June', () => {
    expect(defaultYearLabel('2026-12-17')).toBe('2026-2027');
    expect(defaultYearLabel('2027-03-01')).toBe('2026-2027');
    expect(defaultYearLabel('2027-07-01')).toBe('2027-2028');
    expect(defaultYearDates('2026-2027')).toEqual({
      startDate: '2026-09-15',
      endDate: '2027-06-30',
    });
    expect(defaultYearDates('x')).toBeNull();
  });
});
