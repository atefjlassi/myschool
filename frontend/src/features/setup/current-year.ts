/**
 * Current academic year of an establishment (design §6.2, `AcademicStructureApi.currentYear`):
 * the year containing `today`; otherwise the latest one that started before; otherwise the
 * earliest future one. Plain ISO dates compare as strings.
 */
export function currentYear<T extends { startDate: string; endDate: string }>(
  years: readonly T[],
  today: string,
): T | null {
  const containing = years.find((y) => y.startDate <= today && today <= y.endDate);
  if (containing) return containing;
  const past = years
    .filter((y) => y.startDate <= today)
    .sort((a, b) => b.startDate.localeCompare(a.startDate));
  if (past[0]) return past[0];
  const future = [...years].sort((a, b) => a.startDate.localeCompare(b.startDate));
  return future[0] ?? null;
}

/**
 * Default label of a new year: the school year that contains `today` (from July on, the year
 * starting this September), e.g. 2026-12-17 → `2026-2027`.
 */
export function defaultYearLabel(today: string): string {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const first = month >= 7 ? year : year - 1;
  return `${first}-${first + 1}`;
}

/** Defaults of §8.4: 15 September → 30 June of the label years (no term defaults). */
export function defaultYearDates(label: string): { startDate: string; endDate: string } | null {
  const m = /^(\d{4})-(\d{4})$/.exec(label);
  if (!m) return null;
  return { startDate: `${m[1]}-09-15`, endDate: `${m[2]}-06-30` };
}
