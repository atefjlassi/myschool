const YEAR_HUES = [20, 55, 92, 135, 175, 225, 275, 330];
const PRESCHOOL_HUES: Record<string, number> = { PS: 250, MS: 300, GS: 350 };
/** 1ère secondaire starts two colours further, so that no level of a collège and lycée shares its colour. */
const SECONDARY_SHIFT = 2;

/**
 * Colour of a level, from its short code: "5B" is basic education, "1S" or "3M" secondary, whatever the
 * section. A school can rename its codes: one without a year has no colour (`null`).
 */
export function levelHue(shortCode: string | null | undefined): number | null {
  if (!shortCode) return null;
  const code = shortCode.trim().toUpperCase();
  const [, year, basic] = /^(\d+)(B(?![A-Z]))?/.exec(code) ?? [];
  if (!year || Number(year) < 1) return PRESCHOOL_HUES[code] ?? null;
  const place = Number(year) - 1 + (basic ? 0 : SECONDARY_SHIFT);
  return YEAR_HUES[place % YEAR_HUES.length];
}
