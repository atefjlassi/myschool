import type { EstablishmentValues } from './schemas';

type CycleLabels = { code: string; labelFr: string; labelAr: string };

/**
 * Decision 1 (design §6.6): "one establishment per cycle" creates one establishment per ticked
 * cycle (catalog order), named "{nameFr} — {cycle}" (AR likewise when an AR name is given).
 */
export function establishmentItems(
  values: EstablishmentValues,
  cycles: readonly CycleLabels[],
  split: boolean,
): EstablishmentValues[] {
  if (!split) return [values];
  return cycles
    .filter((c) => values.cycles.includes(c.code))
    .map((c) => ({
      ...values,
      cycles: [c.code],
      nameFr: `${values.nameFr.trim()} — ${c.labelFr}`,
      nameAr: values.nameAr.trim() ? `${values.nameAr.trim()} — ${c.labelAr}` : '',
    }));
}

/**
 * After a partial failure of a split creation: the first `created` cycles (catalog order) exist,
 * so a retry only sends the others (still one establishment per cycle).
 */
export function remainingCycles(
  values: EstablishmentValues,
  cycles: readonly CycleLabels[],
  created: number,
): string[] {
  const ordered = cycles.filter((c) => values.cycles.includes(c.code)).map((c) => c.code);
  return ordered.slice(created);
}
