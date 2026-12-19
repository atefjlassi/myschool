// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * AC-24 / ADR-0007 §5: logical utilities only (ms-, pe-, start-, border-s, text-start…).
 * Token-bounded: a class must start a token (not inside `slide-in-from-left` or `html-`), with
 * or without a variant prefix (`md:`, `hover:`) or a negative sign.
 */
const PHYSICAL_CLASS = new RegExp(
  String.raw`(?<![\w-])-?(?:` +
    [
      String.raw`(?:scroll-)?[mp][lr]-`, // ml-2, pr-4, scroll-ml-2, -mr-1
      String.raw`(?:left|right)-`, // left-0, right-2
      String.raw`(?:border|rounded)-[lr](?![\w])`, // border-l, border-r-2, rounded-l-md
      String.raw`rounded-[tb][lr](?![\w])`, // rounded-tl, rounded-br-lg
      String.raw`text-(?:left|right)(?![\w])`, // text-left
      String.raw`(?:float|clear)-(?:left|right)(?![\w])`, // float-right
    ].join('|') +
    ')',
);

/** Physical CSS properties/values in stylesheets. */
const PHYSICAL_CSS =
  /(?:margin|padding|border|inset|scroll-margin|scroll-padding)-(?:left|right)\b|(?<![\w-])(?:left|right)\s*:|(?:text-align|float|clear)\s*:\s*(?:left|right)\b/;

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
  it('src/**/*.{tsx,ts,css} uses logical utilities and properties only', () => {
    const offenders: string[] = [];
    const here = fileURLToPath(new URL('.', import.meta.url));
    for (const file of files(here)) {
      const css = file.endsWith('.css');
      readFileSync(file, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          if (PHYSICAL_CLASS.test(line) || (css && PHYSICAL_CSS.test(line))) {
            offenders.push(`${relative(here, file)}:${i + 1}: ${line.trim()}`);
          }
        });
    }
    expect(offenders).toEqual([]);
  });

  it('the class pattern catches physical utilities and accepts logical ones', () => {
    const physical = [
      'ml-2',
      'pr-4',
      '-mr-1',
      'md:pl-6',
      'hover:mr-auto',
      'left-0',
      '-right-2',
      'border-l',
      'border-r-2',
      'rounded-l',
      'rounded-r-md',
      'rounded-tl-lg',
      'rounded-br',
      'text-left',
      'sm:text-right',
      'float-left',
      'clear-right',
      'scroll-ml-4',
      'scroll-pr-2',
    ];
    for (const cls of physical) {
      expect(PHYSICAL_CLASS.test(`className="a ${cls} b"`), cls).toBe(true);
    }
    const logical = [
      'ms-2',
      'pe-4',
      '-me-1',
      'start-0',
      'end-2',
      'border-s',
      'border-e-2',
      'rounded-s-md',
      'rounded-lg',
      'rounded-ss-lg',
      'text-start',
      'text-end',
      'float-start',
      'scroll-ms-4',
      'rtl:rotate-180',
      'ltr:hidden',
      'slide-in-from-start',
      'slide-out-to-end',
      'data-[side=left]:hidden',
      'html-',
      'copyright-',
      'px-2',
      'py-1',
      'pt-2',
      'mb-4',
    ];
    for (const cls of logical) {
      expect(PHYSICAL_CLASS.test(`className="a ${cls} b"`), cls).toBe(false);
    }
  });

  it('the stylesheet pattern catches physical properties and accepts logical ones', () => {
    for (const decl of [
      'margin-left: 1rem;',
      'padding-right: 0;',
      'border-left: 1px solid;',
      'border-right-width: 2px;',
      'left: 0;',
      'right : 4px;',
      'text-align: left;',
      'text-align:right;',
      'float: left;',
    ]) {
      expect(PHYSICAL_CSS.test(decl), decl).toBe(true);
    }
    for (const decl of [
      'margin-inline-start: 1rem;',
      'padding-inline-end: 0;',
      'border-inline-start: 1px solid;',
      'inset-inline-start: 0;',
      'text-align: start;',
      'float: inline-start;',
      '--color-sidebar-border: var(--sidebar-border);',
      '@apply border-border outline-ring/50;',
    ]) {
      expect(PHYSICAL_CSS.test(decl), decl).toBe(false);
    }
  });
});
