import type { AcademicYear } from './types';

/**
 * Year shown by a Settings page: `?year=<id>` among the establishment's years, `?year=new` for a
 * new one (academic years page), otherwise the current year.
 */
export function selectYear(
  years: readonly AcademicYear[],
  current: AcademicYear | null,
  raw: string | string[] | undefined,
): { year: AcademicYear | null; isNew: boolean } {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value === 'new') return { year: null, isNew: true };
  const chosen = value ? years.find((y) => y.id === value) : undefined;
  return { year: chosen ?? current, isNew: false };
}
