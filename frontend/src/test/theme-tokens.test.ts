// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Screens use the theme's names only: a raw palette colour would not follow the dark theme. */
const PALETTE =
  'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|brand|error|bluelight';
const RAW_COLOUR = new RegExp(
  String.raw`(?<![\w-])(?:bg|text|border|ring|outline|fill|stroke|divide|from|via|to|shadow|decoration|accent|caret)(?:-[setbxy])?-(?:(?:${PALETTE})-\d{2,3}|white|black)(?![\w-])`,
);
/** Utilities of the look this theme replaced: Tailwind would silently ignore them. */
const REMOVED_CLASS =
  /(?<![\w/-])(?:text-(?:title|heading|theme)-[\w]+|shadow-theme-\w+|menu-(?:item|dropdown)-[\w-]+|page-banner|data-table)(?![\w-])/;

const src = join(__dirname, '..');
const files = readdirSync(src, { recursive: true, encoding: 'utf8' })
  .filter((name) => name.endsWith('.tsx') && !name.endsWith('.test.tsx'))
  .map((name) => join(src, name));

function offenders(pattern: RegExp, keep: (file: string) => boolean = () => true): string[] {
  return files.filter(keep).flatMap((file) =>
    readFileSync(file, 'utf8')
      .split('\n')
      .flatMap((line, i) =>
        pattern.test(line) ? [`${relative(src, file)}:${i + 1}: ${line.trim()}`] : [],
      ),
  );
}

describe('theme tokens', () => {
  it('no raw palette colour outside components/ui', () => {
    const screens = (file: string) => !file.includes(join('components', 'ui'));
    expect(offenders(RAW_COLOUR, screens)).toEqual([]);
  });

  it('no class of the previous look', () => {
    expect(offenders(REMOVED_CLASS)).toEqual([]);
  });

  it('the patterns catch what they should and nothing else', () => {
    for (const cls of ['bg-gray-50', 'hover:text-brand-500', 'border-s-red-300', 'text-white']) {
      expect(RAW_COLOUR.test(cls), cls).toBe(true);
    }
    for (const cls of ['bg-muted', 'text-destructive', 'border-success/30', 'whitespace-nowrap']) {
      expect(RAW_COLOUR.test(cls), cls).toBe(false);
    }
    expect(REMOVED_CLASS.test('text-heading-six')).toBe(true);
    expect(REMOVED_CLASS.test('text-base')).toBe(false);
  });
});
