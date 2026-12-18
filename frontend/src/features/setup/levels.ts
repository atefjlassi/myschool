import { pairKey } from './catalog-label';
import type { OfferedLevelSelectionInput } from './schemas';
import type { Catalog, CatalogLevel, Cycle, OfferedLevel } from './types';

/** Picker state: ticked level ids and ticked `levelId/sectionId` keys. */
export type LevelsState = { levels: string[]; sections: string[] };

export function catalogLevels(catalog: Catalog): CatalogLevel[] {
  return catalog.cycles.flatMap((c) => c.levels);
}

/**
 * AC-5: with no offered level yet, every level of the establishment's cycles is pre-ticked;
 * sections of `REQUIRED` levels are not (AC-6). Otherwise the existing pairs (active or not).
 */
export function initialLevelsState(
  catalog: Catalog,
  cycles: readonly Cycle[],
  offered: readonly OfferedLevel[],
): LevelsState {
  if (offered.length === 0) {
    return {
      levels: catalog.cycles
        .filter((c) => cycles.includes(c.code))
        .flatMap((c) => c.levels.map((l) => l.id)),
      sections: [],
    };
  }
  return {
    levels: [...new Set(offered.map((o) => o.catalogLevelId))],
    sections: offered
      .filter((o) => o.catalogSectionId)
      .map((o) => pairKey(o.catalogLevelId, o.catalogSectionId)),
  };
}

/** The `PUT` body in catalog order; a ticked `NONE` level has no sections. */
export function selectionOf(catalog: Catalog, state: LevelsState): OfferedLevelSelectionInput {
  return {
    levels: catalogLevels(catalog)
      .filter((l) => state.levels.includes(l.id))
      .map((l) => ({
        catalogLevelId: l.id,
        catalogSectionIds:
          l.sectionMode === 'REQUIRED'
            ? l.sections
                .filter((s) => state.sections.includes(pairKey(l.id, s.id)))
                .map((s) => s.id)
            : [],
      })),
  };
}

/** Pair keys a selection would create or keep. */
export function selectedPairKeys(selection: OfferedLevelSelectionInput): string[] {
  return selection.levels.flatMap((l) =>
    l.catalogSectionIds.length === 0
      ? [pairKey(l.catalogLevelId)]
      : l.catalogSectionIds.map((s) => pairKey(l.catalogLevelId, s)),
  );
}

/** True when the selection is exactly what exists (nothing to write). */
export function isUnchanged(
  selection: OfferedLevelSelectionInput,
  offered: readonly OfferedLevel[],
): boolean {
  const next = selectedPairKeys(selection).sort();
  const current = offered.map((o) => pairKey(o.catalogLevelId, o.catalogSectionId)).sort();
  return next.length === current.length && next.every((k, i) => k === current[i]);
}

/** Existing deactivated pairs that stay selected: kept, and kept inactive (AC-8). */
export function keptInactive(
  selection: OfferedLevelSelectionInput,
  offered: readonly OfferedLevel[],
): string[] {
  const selected = new Set(selectedPairKeys(selection));
  return offered
    .filter((o) => !o.active)
    .map((o) => pairKey(o.catalogLevelId, o.catalogSectionId))
    .filter((k) => selected.has(k));
}
