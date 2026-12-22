// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import catalog from '../../../e2e/stub/catalog.json';

/**
 * The stub's catalog fixture (e2e/stub/catalog.json) must match catalog release 1 of the backend
 * migration (design §11): same ids, codes, short codes and section pairs, 4/16/10/18.
 */
const MIGRATIONS = join(__dirname, '../../../../backend/src/main/resources/db/migration');

describe('stub catalog fixture = catalog release 1', () => {
  const file = readdirSync(MIGRATIONS).find((f) => f.endsWith('__academic_catalog_release_1.sql'));
  const sql = file ? readFileSync(join(MIGRATIONS, file), 'utf8') : '';

  it('finds the migration', () => {
    expect(file).toBeDefined();
  });

  it('has the same counts and every id/code/short code of the migration', () => {
    const levels = catalog.cycles.flatMap((c) => c.levels);
    const sections = new Map(levels.flatMap((l) => l.sections).map((s) => [s.id, s]));
    expect(catalog.cycles).toHaveLength(4);
    expect(levels).toHaveLength(16);
    expect(sections.size).toBe(10);
    expect(levels.reduce((n, l) => n + l.sections.length, 0)).toBe(18);
    for (const c of catalog.cycles) expect(sql).toContain(`('${c.id}', '${c.code}'`);
    for (const l of levels) {
      expect(sql).toContain(`'${l.code}'`);
      expect(sql).toContain(`('${l.id}'`);
      expect(sql).toMatch(new RegExp(`'${l.shortCode}', '${l.sectionMode}'`));
      for (const s of l.sections) expect(sql).toContain(`('${l.id}', '${s.id}'`);
    }
    for (const s of sections.values()) expect(sql).toContain(`('${s.id}', '${s.code}'`);
  });

  it('every label exists in FR and AR (AC-11)', () => {
    const all = [
      ...catalog.cycles,
      ...catalog.cycles.flatMap((c) => c.levels),
      ...catalog.cycles.flatMap((c) => c.levels.flatMap((l) => l.sections)),
    ];
    for (const e of all) {
      expect(e.labelFr.trim()).not.toBe('');
      expect(e.labelAr.trim()).not.toBe('');
    }
  });

  it('has the school calendars of catalog release 2 (AC-3b)', () => {
    const release = readdirSync(MIGRATIONS).find((f) =>
      f.endsWith('__academic_catalog_release_2_school_calendar.sql'),
    );
    const calendar = readFileSync(join(MIGRATIONS, release!), 'utf8');
    expect(catalog.catalogVersion).toBe(2);
    for (const year of catalog.schoolYears) {
      expect(calendar).toContain(
        `('${year.label}', DATE '${year.startDate}', DATE '${year.endDate}', 2)`,
      );
      for (const term of year.terms) {
        expect(calendar).toContain(
          `('${year.label}', ${term.ordinal}, DATE '${term.startDate}', DATE '${term.endDate}')`,
        );
      }
    }
  });
});
