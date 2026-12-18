import { describe, expect, it } from 'vitest';
import catalog from '../../../e2e/stub/catalog.json';
import { initialLevelsState, isUnchanged, keptInactive, selectionOf } from './levels';
import type { Catalog, OfferedLevel } from './types';

const CATALOG = catalog as Catalog;
const L = Object.fromEntries(CATALOG.cycles.flatMap((c) => c.levels).map((l) => [l.code, l]));
const MATH4 = L.SECONDARY_4.sections.find((s) => s.code === 'MATHEMATICS')!.id;

function offered(levelId: string, sectionId: string | null, active = true): OfferedLevel {
  return {
    id: `${levelId.slice(0, 30)}${sectionId ? 'x' : 'y'}`,
    academicYearId: 'y',
    catalogLevelId: levelId,
    catalogSectionId: sectionId,
    catalogVersion: 1,
    labelFr: 'x',
    labelAr: 'x',
    shortCode: 'x',
    sortOrder: 1,
    active,
    version: 3,
  };
}

describe('levels picker state (AC-5, AC-6)', () => {
  it('pre-ticks every level of the establishment cycles, no sections', () => {
    const state = initialLevelsState(CATALOG, ['PRIMARY', 'SECONDARY'], []);
    expect(state.levels).toHaveLength(6 + 4);
    expect(state.levels).toContain(L.SECONDARY_3.id);
    expect(state.levels).not.toContain(L.PREPARATORY_7.id);
    expect(state.sections).toEqual([]);
  });

  it('starts from the existing pairs when the year has offered levels', () => {
    const state = initialLevelsState(
      CATALOG,
      ['PRIMARY'],
      [offered(L.PRIMARY_1.id, null), offered(L.SECONDARY_4.id, MATH4)],
    );
    expect(state).toEqual({
      levels: [L.PRIMARY_1.id, L.SECONDARY_4.id],
      sections: [`${L.SECONDARY_4.id}/${MATH4}`],
    });
  });

  it('builds the PUT body in catalog order', () => {
    const selection = selectionOf(CATALOG, {
      levels: [L.SECONDARY_4.id, L.PRIMARY_2.id],
      sections: [`${L.SECONDARY_4.id}/${MATH4}`],
    });
    expect(selection.levels).toEqual([
      { catalogLevelId: L.PRIMARY_2.id, catalogSectionIds: [] },
      { catalogLevelId: L.SECONDARY_4.id, catalogSectionIds: [MATH4] },
    ]);
  });

  it('detects an unchanged selection and the kept deactivated pairs', () => {
    const existing = [offered(L.PRIMARY_1.id, null), offered(L.PRIMARY_2.id, null, false)];
    const same = selectionOf(CATALOG, { levels: [L.PRIMARY_1.id, L.PRIMARY_2.id], sections: [] });
    expect(isUnchanged(same, existing)).toBe(true);
    expect(keptInactive(same, existing)).toEqual([L.PRIMARY_2.id]);
    const fewer = selectionOf(CATALOG, { levels: [L.PRIMARY_1.id], sections: [] });
    expect(isUnchanged(fewer, existing)).toBe(false);
    expect(keptInactive(fewer, existing)).toEqual([]);
  });
});
