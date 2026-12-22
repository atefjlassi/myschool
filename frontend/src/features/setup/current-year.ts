import { type AcademicYearValues, TERMS_PER_YEAR } from './schemas';
import type { AcademicYear, CatalogSchoolYear } from './types';

/**
 * The one rule for the current school year (F-101 AC-13, `AcademicStructureApi.currentYear`): the
 * year containing `today`; otherwise the next one to start (summer break); otherwise the most
 * recent. Plain ISO dates compare as strings.
 */
export function currentYear<T extends { startDate: string; endDate: string }>(
  years: readonly T[],
  today: string,
): T | null {
  const byStart = [...years].sort((a, b) => a.startDate.localeCompare(b.startDate));
  return byStart.find((y) => y.endDate >= today) ?? byStart.at(-1) ?? null;
}

/**
 * Default label of a new year: the school year that contains `today` (from July on, the year
 * starting this September), or the first one after it that the establishment does not have yet.
 */
export function defaultYearLabel(today: string, taken: readonly string[] = []): string {
  const year = Number(today.slice(0, 4));
  let first = Number(today.slice(5, 7)) >= 7 ? year : year - 1;
  while (taken.includes(`${first}-${first + 1}`)) first++;
  return `${first}-${first + 1}`;
}

/**
 * AC-3a: the published national calendar of `label`; without one, 15 September → 30 June and empty
 * terms, so no term date is ever guessed. `null` for a malformed label.
 */
export function usualDates(
  label: string,
  calendars: readonly CatalogSchoolYear[],
): { values: AcademicYearValues; published: boolean } | null {
  const calendar = calendars.find((c) => c.label === label);
  if (calendar) return { values: yearValues(calendar), published: true };
  const m = /^(\d{4})-(\d{4})$/.exec(label);
  if (!m || Number(m[2]) !== Number(m[1]) + 1) return null;
  return {
    values: {
      label,
      startDate: `${m[1]}-09-15`,
      endDate: `${m[2]}-06-30`,
      terms: Array.from({ length: TERMS_PER_YEAR }, () => ({ startDate: '', endDate: '' })),
    },
    published: false,
  };
}

/** Form values of an academic year or a published calendar. */
export function yearValues(
  year: Pick<AcademicYear, 'label' | 'startDate' | 'endDate'> & {
    terms: ReadonlyArray<{ ordinal: number; startDate: string; endDate: string }>;
  },
): AcademicYearValues {
  return {
    label: year.label,
    startDate: year.startDate,
    endDate: year.endDate,
    terms: Array.from({ length: TERMS_PER_YEAR }, (_, i) => {
      const term = year.terms.find((t) => t.ordinal === i + 1);
      return { startDate: term?.startDate ?? '', endDate: term?.endDate ?? '' };
    }),
  };
}

export function sameDates(a: AcademicYearValues, b: AcademicYearValues): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
