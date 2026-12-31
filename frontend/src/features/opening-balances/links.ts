/** `class`: a class, or `none` for the students without one. */
export const NO_CLASS = 'none';

export const openingBalancesHref = (establishmentId: string, classId?: string | null) =>
  `/fee-plan/opening-balances?establishment=${establishmentId}${classId ? `&class=${classId}` : ''}`;

export const openingFileHref = (establishmentId: string) =>
  `/fee-plan/opening-balances/file?establishment=${establishmentId}`;
