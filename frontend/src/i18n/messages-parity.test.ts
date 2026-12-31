// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import ar from '../../messages/ar.json';
import fr from '../../messages/fr.json';
import platformFr from '../../messages/platform/fr.json';

function keys(obj: object, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === 'object' ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`],
  );
}

function leaves(obj: object): Array<[string, unknown]> {
  return keys(obj).map((k) => [k, k.split('.').reduce<unknown>((o, p) => (o as never)[p], obj)]);
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(tsx?)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe('messages (AC-24)', () => {
  it('fr.json and ar.json have exactly the same keys', () => {
    expect(keys(ar).sort()).toEqual(keys(fr).sort());
  });

  it('has no empty translation, and the same ICU placeholders in both languages', () => {
    const arMap = new Map(leaves(ar));
    for (const [key, value] of leaves(fr)) {
      expect(typeof value === 'string' && value.trim() !== '', `fr ${key}`).toBe(true);
      const arValue = arMap.get(key) as string;
      expect(arValue.trim() !== '', `ar ${key}`).toBe(true);
      // `one {fille}` is a plural form of one word, not a placeholder.
      const placeholders = (s: string) =>
        (s.match(/(?<!\b(?:zero|one|two|few|many|other) |=\d+ )\{\w+\}/g) ?? []).sort();
      expect(placeholders(arValue), key).toEqual(placeholders(value as string));
    }
  });

  it('platform console strings (French only, F-004 §10.1) are non-empty and do not clash', () => {
    expect(Object.keys(fr)).not.toContain('platform');
    for (const [key, value] of leaves(platformFr)) {
      expect(typeof value === 'string' && value.trim() !== '', `platform ${key}`).toBe(true);
    }
  });

  it('every static t("…") key used in the app exists', () => {
    const all = new Set([...keys(fr), ...keys({ platform: platformFr })]);
    const root = fileURLToPath(new URL('..', import.meta.url));
    for (const file of sourceFiles(root)) {
      const code = readFileSync(file, 'utf8');
      const ns = code.match(/(?:useTranslations|getTranslations)\(\s*'([\w.]+)'\s*\)/)?.[1];
      for (const [, key] of code.matchAll(/\bt\(\s*'([\w.]+)'/g)) {
        const full = ns ? `${ns}.${key}` : key;
        expect(all.has(full), `${file}: ${full}`).toBe(true);
      }
    }
  });
});
