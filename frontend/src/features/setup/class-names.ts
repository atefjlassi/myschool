/** Class naming (AC-7, design §8.4): pattern tokens `{code}`, `{n}` (1, 2…) and `{letter}` (A, B…). */
export const DEFAULT_CLASS_PATTERN = '{code}{n}';
/** Proposed ways of naming: 7B1, 7B2… or 7BA, 7BB… */
export const CLASS_PATTERNS = [DEFAULT_CLASS_PATTERN, '{code}{letter}'] as const;
export const MAX_CLASS_NAME_LENGTH = 30;
export const MAX_CLASSES_PER_LEVEL = 30;

/** Same normalisation as the backend: trimmed, inner whitespace collapsed. */
export function normalizeClassName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

/** Backend name rule (`^[\p{L}\p{N} ._/-]+$`, 1..30). */
export const CLASS_NAME_PATTERN = /^[\p{L}\p{N} ._/-]+$/u;

/** 1 → A, 26 → Z, 27 → AA. */
export function letterOf(n: number): string {
  let out = '';
  let rest = n;
  while (rest > 0) {
    const r = (rest - 1) % 26;
    out = String.fromCharCode(65 + r) + out;
    rest = Math.floor((rest - 1) / 26);
  }
  return out;
}

export type ClassNamesResult =
  | { ok: true; names: string[] }
  | { ok: false; error: 'patternNoCounter' | 'tooLong' | 'format' | 'count' };

/**
 * Names for `count` classes of a level with short code `code`, numbered from `start` (so a
 * second generation continues after the existing classes). A pattern without `{n}`/`{letter}`
 * only works for a single class.
 */
export function generateClassNames(
  pattern: string,
  code: string,
  count: number,
  start = 1,
): ClassNamesResult {
  if (!Number.isInteger(count) || count < 0 || count > MAX_CLASSES_PER_LEVEL) {
    return { ok: false, error: 'count' };
  }
  const hasCounter = pattern.includes('{n}') || pattern.includes('{letter}');
  if (count > 1 && !hasCounter) return { ok: false, error: 'patternNoCounter' };
  const names: string[] = [];
  for (let i = 0; i < count; i++) {
    const n = start + i;
    const name = normalizeClassName(
      pattern
        .replaceAll('{code}', code)
        .replaceAll('{n}', String(n))
        .replaceAll('{letter}', letterOf(n)),
    );
    if (name.length > MAX_CLASS_NAME_LENGTH) return { ok: false, error: 'tooLong' };
    if (!name || !CLASS_NAME_PATTERN.test(name)) return { ok: false, error: 'format' };
    names.push(name);
  }
  return { ok: true, names };
}

/** Indexes of names that repeat (case-insensitive) within `names` or against `existing`. */
export function duplicateIndexes(names: readonly string[], existing: readonly string[] = []) {
  const taken = new Set(existing.map((n) => normalizeClassName(n).toLowerCase()));
  const seen = new Map<string, number>();
  const out = new Set<number>();
  names.forEach((raw, i) => {
    const key = normalizeClassName(raw).toLowerCase();
    if (!key) return;
    if (taken.has(key)) out.add(i);
    const first = seen.get(key);
    if (first !== undefined) {
      out.add(first);
      out.add(i);
    } else seen.set(key, i);
  });
  return out;
}
