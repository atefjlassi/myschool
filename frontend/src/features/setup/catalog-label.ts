/** Catalog and offered-level labels come from the API in FR and AR; pick the locale's (AC-11). */
export function label(entity: { labelFr: string; labelAr: string }, locale: string): string {
  return locale === 'ar' ? entity.labelAr : entity.labelFr;
}

/** Names with an optional AR variant (establishments, services): AR falls back to FR. */
export function nameOf(entity: { nameFr: string; nameAr?: string | null }, locale: string): string {
  return locale === 'ar' && entity.nameAr ? entity.nameAr : entity.nameFr;
}

/** Key of a catalog level/section pair (`levelId` or `levelId/sectionId`). */
export function pairKey(levelId: string, sectionId?: string | null): string {
  return sectionId ? `${levelId}/${sectionId}` : levelId;
}
