// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  addDays,
  daysBetween,
  formatDateTime,
  formatPlainDate,
  isPlainDate,
  todayInTunis,
  tunisDayStart,
  ageOn,
} from './dates';

describe('dates', () => {
  it('validates plain dates', () => {
    expect(isPlainDate('2027-09-30')).toBe(true);
    expect(isPlainDate('2027-02-30')).toBe(false);
    expect(isPlainDate('30/09/2027')).toBe(false);
    expect(isPlainDate(null)).toBe(false);
  });

  it('formats a plain date without any time-zone shift, Latin digits in fr and ar', () => {
    expect(formatPlainDate('2027-01-01', 'fr')).toBe('1 janvier 2027');
    const ar = formatPlainDate('2027-01-01', 'ar');
    expect(ar).toContain('2027');
    expect(ar).toMatch(/^1 /);
    expect(ar).not.toMatch(/[٠-٩]/);
  });

  it('formats instants in Tunis time', () => {
    expect(formatDateTime('2026-12-15T23:30:00Z', 'fr')).toBe('16/12/2026 00:30');
  });

  it("todayInTunis uses Tunis's calendar day (UTC+1)", () => {
    expect(todayInTunis(new Date('2026-12-15T22:59:59Z'))).toBe('2026-12-15');
    expect(todayInTunis(new Date('2026-12-15T23:00:00Z'))).toBe('2026-12-16');
  });

  it('ageOn: completed years, the birthday included; never negative', () => {
    expect(ageOn('2014-12-22', '2026-12-22')).toBe(12);
    expect(ageOn('2014-12-23', '2026-12-22')).toBe(11);
    expect(ageOn('2016-02-29', '2027-02-28')).toBe(10);
    expect(ageOn('2016-02-29', '2027-03-01')).toBe(11);
    expect(ageOn('2026-12-01', '2026-12-22')).toBe(0);
    expect(ageOn('2027-01-01', '2026-12-22')).toBe(0);
  });

  it('day arithmetic on plain dates', () => {
    expect(daysBetween('2026-12-15', '2026-12-30')).toBe(15);
    expect(daysBetween('2026-12-15', '2026-12-14')).toBe(-1);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(tunisDayStart('2026-12-15')).toBe('2026-12-15T00:00:00+01:00');
  });
});
