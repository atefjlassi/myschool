// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { duplicateIndexes, generateClassNames, letterOf, normalizeClassName } from './class-names';

describe('generateClassNames (AC-7)', () => {
  it('{code}{n} → 7B1…7B3', () => {
    expect(generateClassNames('{code}{n}', '7B', 3)).toEqual({
      ok: true,
      names: ['7B1', '7B2', '7B3'],
    });
  });

  it('{letter} → 4MA, 4MB', () => {
    expect(generateClassNames('{code}{letter}', '4M', 2)).toEqual({
      ok: true,
      names: ['4MA', '4MB'],
    });
  });

  it('continues numbering after existing classes', () => {
    expect(generateClassNames('{code}{n}', '1B', 2, 3)).toEqual({
      ok: true,
      names: ['1B3', '1B4'],
    });
  });

  it('a pattern without {n}/{letter} only works for one class', () => {
    expect(generateClassNames('{code}', '9B', 1)).toEqual({ ok: true, names: ['9B'] });
    expect(generateClassNames('{code}', '9B', 2)).toEqual({ ok: false, error: 'patternNoCounter' });
  });

  it('rejects names over 30 characters, bad characters and counts out of 0..30', () => {
    expect(generateClassNames(`${'x'.repeat(30)}{n}`, '1B', 1)).toEqual({
      ok: false,
      error: 'tooLong',
    });
    expect(generateClassNames('{code}#{n}', '1B', 1)).toEqual({ ok: false, error: 'format' });
    expect(generateClassNames('{code}{n}', '1B', 31)).toEqual({ ok: false, error: 'count' });
    expect(generateClassNames('{code}{n}', '1B', 0)).toEqual({ ok: true, names: [] });
  });

  it('letters go A…Z then AA', () => {
    expect([1, 2, 26, 27, 28].map(letterOf)).toEqual(['A', 'B', 'Z', 'AA', 'AB']);
  });

  it('normalises like the backend and finds duplicates case-insensitively', () => {
    expect(normalizeClassName('  7B   1 ')).toBe('7B 1');
    expect([...duplicateIndexes(['7B1', '7b1', '7B2'])].sort()).toEqual([0, 1]);
    expect([...duplicateIndexes(['7B3', '7B2'], ['7b2'])]).toEqual([1]);
  });
});
