import { describe, expect, it } from 'vitest';
import { alternative, catalogLevelOptions, placesOf, totals } from './places';

const c = (name: string, studentCount: number, capacity: number | null) => ({
  id: name,
  name,
  studentCount,
  capacity,
  girlCount: 0,
  boyCount: 0,
});

describe('placesOf (F-103 AC-6)', () => {
  it('counts the free places, then full, then how many are over', () => {
    expect(placesOf(c('7B1', 24, 30))).toEqual({ kind: 'free', n: 6 });
    expect(placesOf(c('7B1', 24, 30), 6)).toEqual({ kind: 'full' });
    expect(placesOf(c('7B1', 30, 30), 3)).toEqual({ kind: 'over', n: 3 });
  });

  it('never warns without a number of places', () => {
    expect(placesOf(c('7B1', 200, null), 50)).toEqual({ kind: 'unlimited' });
  });
});

describe('alternative', () => {
  const classes = [c('7B1', 30, 30), c('7B2', 24, 30), c('7B3', 21, 30), c('7B4', 5, null)];

  it('proposes the emptiest class with room for all of them', () => {
    expect(alternative(classes, '7B1', 3)).toEqual({ name: '7B3', free: 9 });
  });

  it('proposes none when no class has room', () => {
    expect(alternative(classes, '7B1', 10)).toBeNull();
  });
});

describe('totals', () => {
  it('adds the students without a class to those of the classes', () => {
    const level = { id: 'l', catalogLevelId: 'k', labelFr: '', labelAr: '', shortCode: '7B' };
    expect(
      totals([{ level, classes: [c('7B1', 30, 30), c('7B2', 24, 30)], withoutClassCount: 5 }]),
    ).toEqual({ classes: 2, students: 59, withoutClass: 5 });
  });
});

describe('catalogLevelOptions (AC-18)', () => {
  it('gives one option per catalog level, named by what its sections share', () => {
    expect(
      catalogLevelOptions([
        { catalogLevelId: 'a', label: '7ème année de base' },
        { catalogLevelId: 'b', label: '2ème année – Sciences' },
        { catalogLevelId: 'b', label: '2ème année – Lettres' },
        { catalogLevelId: 'a', label: '7ème année de base' },
      ]),
    ).toEqual([
      { value: 'a', label: '7ème année de base' },
      { value: 'b', label: '2ème année' },
    ]);
  });
});
