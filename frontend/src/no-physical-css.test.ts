import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/** AC-24 / ADR-0007 §5: logical utilities only (ms-, pe-, start-, text-start…). */
const PHYSICAL =
  /\b-?(ml|mr|pl|pr|left|right|border-l|border-r|rounded-l|rounded-r|text-left|text-right)-/;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.(tsx|ts|css)$/.test(name) && !/\.test\.tsx?$/.test(name) && !name.endsWith('.d.ts')
      ? [path]
      : [];
  });
}

describe('no physical-direction CSS (AC-24)', () => {
  it('src/**/*.{tsx,ts,css} uses logical utilities only', () => {
    const offenders: string[] = [];
    for (const file of files(__dirname)) {
      readFileSync(file, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          if (PHYSICAL.test(line))
            offenders.push(`${relative(__dirname, file)}:${i + 1}: ${line.trim()}`);
        });
    }
    expect(offenders).toEqual([]);
  });

  it('the pattern catches physical classes', () => {
    for (const cls of [
      'ml-2',
      'pr-4',
      '-mr-1',
      'left-0',
      'border-l-2',
      'text-right-x',
      'rounded-r-md',
    ]) {
      expect(PHYSICAL.test(`className="${cls}"`), cls).toBe(true);
    }
    for (const cls of [
      'ms-2',
      'pe-4',
      'start-0',
      'border-s',
      'text-start',
      'html-',
      'copyright-',
    ]) {
      expect(PHYSICAL.test(`className="${cls}"`), cls).toBe(false);
    }
  });
});
