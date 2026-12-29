import { pairKey } from './catalog-label';
import type { OfferedLevelSelectionInput } from './schemas';
import type { Catalog, CatalogLevel, CatalogSection, Cycle, OfferedLevel } from './types';

/**
 * Level table state: ticked level ids, ticked `levelId/sectionId` keys and edited short codes by
 * pair key. Ticked = open this year: a deactivated level is shown unticked (AC-8a).
 */
export type LevelsState = {
  levels: string[];
  sections: string[];
  codes?: Record<string, string>;
};

export function catalogLevels(catalog: Catalog): CatalogLevel[] {
  return catalog.cycles.flatMap((c) => c.levels);
}

const keyOf = (o: OfferedLevel) => pairKey(o.catalogLevelId, o.catalogSectionId);

/**
 * AC-5: with no offered level yet, every level of the establishment's cycles is pre-ticked;
 * sections of `REQUIRED` levels are not (AC-6). Otherwise the active pairs.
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
  const active = offered.filter((o) => o.active);
  return {
    levels: [...new Set(active.map((o) => o.catalogLevelId))],
    sections: active.filter((o) => o.catalogSectionId).map(keyOf),
  };
}

/** Short code of a pair before any edit: the saved one, else the catalog's (level + section). */
export function defaultShortCode(
  level: CatalogLevel,
  section: CatalogSection | null,
  existing?: OfferedLevel,
): string {
  return existing?.shortCode ?? `${level.shortCode}${section?.shortCode ?? ''}`;
}

/** The ticked levels in catalog order; a ticked `NONE` level has no sections. */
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

/** Pair keys of a selection. */
export function selectedPairKeys(selection: OfferedLevelSelectionInput): string[] {
  return selection.levels.flatMap((l) =>
    l.catalogSectionIds.length === 0
      ? [pairKey(l.catalogLevelId)]
      : l.catalogSectionIds.map((s) => pairKey(l.catalogLevelId, s)),
  );
}

export type LevelsPlan = {
  /** `PUT` body: the ticked pairs plus the ones kept deactivated. */
  selection: OfferedLevelSelectionInput;
  /** The `PUT` would create or remove a pair. */
  selectionChanged: boolean;
  /** Unticked pairs that have classes: deactivated with them, never deleted (AC-8a). */
  deactivate: OfferedLevel[];
  /** Ticked pairs that were deactivated. */
  activate: OfferedLevel[];
  codes: Array<{ catalogLevelId: string; catalogSectionId: string | null; shortCode: string }>;
};

/** What saving the table does (AC-8a): create, remove, deactivate or reactivate, rename codes. */
export function planLevels(
  catalog: Catalog,
  state: LevelsState,
  offered: readonly OfferedLevel[],
  classCounts: Readonly<Record<string, number>>,
): LevelsPlan {
  const ticked = new Set(selectedPairKeys(selectionOf(catalog, state)));
  const deactivate = offered.filter(
    (o) => o.active && !ticked.has(keyOf(o)) && (classCounts[o.id] ?? 0) > 0,
  );
  const activate = offered.filter((o) => !o.active && ticked.has(keyOf(o)));
  // The PUT deletes what it does not name: name everything that must stay.
  const kept = offered.filter(
    (o) => !ticked.has(keyOf(o)) && (!o.active || deactivate.includes(o)),
  );
  const selection = selectionOf(catalog, {
    levels: [...state.levels, ...kept.map((o) => o.catalogLevelId)],
    sections: [...state.sections, ...kept.filter((o) => o.catalogSectionId).map(keyOf)].filter(
      (key) =>
        // sections of a level unticked as a whole are not ticked any more
        state.levels.includes(key.split('/')[0]) || kept.some((o) => keyOf(o) === key),
    ),
  });
  const next = selectedPairKeys(selection).sort();
  const current = offered.map(keyOf).sort();
  const existing = new Map(offered.map((o) => [keyOf(o), o]));
  const codes: LevelsPlan['codes'] = [];
  for (const level of catalogLevels(catalog)) {
    for (const section of level.sectionMode === 'REQUIRED' ? level.sections : [null]) {
      const key = pairKey(level.id, section?.id);
      const code = state.codes?.[key]?.trim();
      if (code === undefined || !ticked.has(key)) continue;
      if (code !== defaultShortCode(level, section, existing.get(key))) {
        codes.push({
          catalogLevelId: level.id,
          catalogSectionId: section?.id ?? null,
          shortCode: code,
        });
      }
    }
  }
  return {
    selection,
    selectionChanged: next.length !== current.length || next.some((k, i) => k !== current[i]),
    deactivate,
    activate,
    codes,
  };
}

const ofLevel = (levelId: string) => (key: string) => key.split('/')[0] === levelId;

/** `into` with the row of one level (its tick, sections and codes) taken from `from` (IMP-003). */
export function withLevel(into: LevelsState, from: LevelsState, levelId: string): LevelsState {
  const mine = ofLevel(levelId);
  const codes = (state: LevelsState, keep: (key: string) => boolean) =>
    Object.fromEntries(Object.entries(state.codes ?? {}).filter(([key]) => keep(key)));
  return {
    levels: [...into.levels.filter((id) => id !== levelId), ...from.levels.filter(mine)],
    sections: [...into.sections.filter((key) => !mine(key)), ...from.sections.filter(mine)],
    codes: { ...codes(into, (key) => !mine(key)), ...codes(from, mine) },
  };
}

/** Pair keys (a level, or one of its sections) that differ from what is saved. */
export function changedKeys(
  catalog: Catalog,
  state: LevelsState,
  saved: LevelsState,
  offered: readonly OfferedLevel[],
): Set<string> {
  const existing = new Map(offered.map((o) => [keyOf(o), o]));
  const changed = new Set<string>();
  for (const level of catalogLevels(catalog)) {
    const ticked = state.levels.includes(level.id);
    if (ticked !== saved.levels.includes(level.id)) changed.add(level.id);
    if (!ticked) continue;
    for (const section of level.sectionMode === 'REQUIRED' ? level.sections : [null]) {
      const key = pairKey(level.id, section?.id);
      const on = !section || state.sections.includes(key);
      if (section && on !== saved.sections.includes(key)) changed.add(key);
      const code = state.codes?.[key]?.trim();
      if (on && code !== undefined && code !== defaultShortCode(level, section, existing.get(key)))
        changed.add(key);
    }
  }
  return changed;
}
