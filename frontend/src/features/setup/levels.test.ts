// @vitest-environment node
import { describe, expect, it } from 'vitest';
import catalog from '../../../e2e/stub/catalog.json';
import { initialLevelsState, planLevels, selectionOf } from './levels';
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

  it('a deactivated pair starts unticked', () => {
    const state = initialLevelsState(
      CATALOG,
      ['PRIMARY'],
      [offered(L.PRIMARY_1.id, null), offered(L.PRIMARY_2.id, null, false)],
    );
    expect(state.levels).toEqual([L.PRIMARY_1.id]);
  });
});

describe('what saving the levels does (AC-8a)', () => {
  const one = offered(L.PRIMARY_1.id, null);
  const two = { ...offered(L.PRIMARY_2.id, null), id: 'two' };
  const names = (selection: { levels: Array<{ catalogLevelId: string }> }) =>
    selection.levels.map((l) => l.catalogLevelId);

  it('nothing changed: nothing to send', () => {
    const state = { levels: [L.PRIMARY_1.id, L.PRIMARY_2.id], sections: [] };
    const plan = planLevels(CATALOG, state, [one, two], {});
    expect(plan).toMatchObject({
      selectionChanged: false,
      deactivate: [],
      activate: [],
      codes: [],
    });
  });

  it('unticked: deactivated and kept when it has classes, removed when it has none', () => {
    const state = { levels: [L.PRIMARY_1.id], sections: [] };
    const used = planLevels(CATALOG, state, [one, two], { two: 3 });
    expect(used.deactivate).toEqual([two]);
    expect(names(used.selection)).toEqual([L.PRIMARY_1.id, L.PRIMARY_2.id]);
    expect(used.selectionChanged).toBe(false);

    const unused = planLevels(CATALOG, state, [one, two], {});
    expect(unused.deactivate).toEqual([]);
    expect(names(unused.selection)).toEqual([L.PRIMARY_1.id]);
    expect(unused.selectionChanged).toBe(true);
  });

  it('a deactivated level is never deleted by a save, and comes back when ticked', () => {
    const off = { ...two, active: false };
    const kept = planLevels(CATALOG, { levels: [L.PRIMARY_1.id], sections: [] }, [one, off], {});
    expect(names(kept.selection)).toEqual([L.PRIMARY_1.id, L.PRIMARY_2.id]);
    expect(kept.activate).toEqual([]);
    const back = planLevels(
      CATALOG,
      { levels: [L.PRIMARY_1.id, L.PRIMARY_2.id], sections: [] },
      [one, off],
      {},
    );
    expect(back.activate).toEqual([off]);
    expect(back.selectionChanged).toBe(false);
  });

  it('sections: one with classes is kept while the others of the level go', () => {
    const letters = L.SECONDARY_4.sections.find((s) => s.code === 'LETTERS')!.id;
    const math = { ...offered(L.SECONDARY_4.id, MATH4), id: 'math' };
    const lit = { ...offered(L.SECONDARY_4.id, letters), id: 'lit' };
    // the level is unticked as a whole; only Mathématiques has classes
    const plan = planLevels(CATALOG, { levels: [], sections: [] }, [math, lit], { math: 1 });
    expect(plan.deactivate).toEqual([math]);
    expect(plan.selection.levels).toEqual([
      { catalogLevelId: L.SECONDARY_4.id, catalogSectionIds: [MATH4] },
    ]);
  });

  it('sends only the short codes that really change, for ticked levels', () => {
    const state = {
      levels: [L.PRIMARY_1.id, L.PRIMARY_3.id],
      sections: [],
      codes: { [L.PRIMARY_1.id]: 'x', [L.PRIMARY_3.id]: ' CE2 ', [L.PRIMARY_4.id]: 'NO' },
    };
    expect(planLevels(CATALOG, state, [one], {}).codes).toEqual([
      { catalogLevelId: L.PRIMARY_3.id, catalogSectionId: null, shortCode: 'CE2' },
    ]);
  });
});
