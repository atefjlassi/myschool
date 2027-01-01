/** "Matières" of a school, and one of its levels. The school year stays in the address, as on the other tabs. */
export const subjectsHref = (establishmentId: string, yearId?: string | null) =>
  `/settings/establishments/${establishmentId}/subjects${yearId ? `?year=${yearId}` : ''}`;

export const levelSubjectsHref = (
  establishmentId: string,
  offeredLevelId: string,
  yearId?: string | null,
) =>
  `/settings/establishments/${establishmentId}/subjects/${offeredLevelId}${yearId ? `?year=${yearId}` : ''}`;

/** The page of a level has its own header, in place of the tabs of the school. */
export const isLevelSubjectsPath = (pathname: string) =>
  /^\/settings\/establishments\/[^/]+\/subjects\/[^/]+$/.test(pathname);
