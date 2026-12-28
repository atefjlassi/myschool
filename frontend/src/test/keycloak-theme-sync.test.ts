// @vitest-environment node
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { contrast, fromHex, themeTokens, toHex } from './theme-colours';

/**
 * F-007 design §1.7 / ADR-0015: the Keycloak theme copies the app's design tokens and fonts (no build step
 * inside Keycloak). This test is the only guard against drift: colours equal the light theme of globals.css,
 * and the three woff2 files (and their OFL licences) are byte-equal to src/app/fonts.
 * It also keeps the theme's own rules cheap to check: FR/AR bundles with the same keys, logical CSS only,
 * no external URL and no inline script/style/handler in the login templates (AC-5, AC-40).
 */
// Node environment: import.meta.url is a file: URL (jsdom used to give it an http scheme).
const frontend = fileURLToPath(new URL('../..', import.meta.url));
const theme = join(frontend, '..', 'docker', 'keycloak', 'themes', 'myschool');
const login = join(theme, 'login');
const email = join(theme, 'email');
const read = (path: string) => readFileSync(path, 'utf8');
const sha256 = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');

function files(dir: string, pattern: RegExp): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path, pattern);
    return pattern.test(name) ? [path] : [];
  });
}

/** `--primary: #171717;` in the first `:root` block → { primary: '#171717' } */
function hexTokens(css: string): Record<string, string> {
  const root = css.slice(css.indexOf(':root {')).split('\n}')[0];
  return Object.fromEntries(
    [...root.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});/g)].map(([, name, hex]) => [name, hex]),
  );
}

/** Colours the login pages share with the app; they are light only. */
const SHARED = [
  'background',
  'foreground',
  'primary',
  'primary-foreground',
  'muted',
  'muted-foreground',
  'card',
  'border',
  'input',
  'ring',
  'destructive',
  'success',
  'warning',
  'warning-ground',
  'warning-border',
  'info',
  'board',
  'chalk',
  'chalk-yellow',
  'ledge',
  'ledge-edge',
];

function propertyKeys(path: string): string[] {
  return read(path)
    .split(/\r?\n/)
    .filter((line) => line.trim() && !line.trimStart().startsWith('#'))
    .map((line) => line.slice(0, line.indexOf('=')).trim())
    .sort();
}

/** Same pattern as src/no-physical-css.test.ts (properties and values, not words in comments). */
const PHYSICAL_CSS =
  /(?:margin|padding|border|inset|scroll-margin|scroll-padding)-(?:left|right)\b|(?<![\w-])(?:left|right)\s*:|(?:text-align|float|clear)\s*:\s*(?:left|right)\b/;

describe('Keycloak theme stays in sync with the app (F-007, ADR-0015)', () => {
  const themeCss = read(join(login, 'resources/css/myschool.css'));

  it('colours equal the light theme of globals.css', () => {
    const app = themeTokens(':root');
    const copy = hexTokens(themeCss);
    for (const name of SHARED) expect(copy[name], name).toBe(toHex(app[name]));
  });

  it('text on the tinted grounds of alerts and badges reaches 4.5:1', () => {
    const copy = hexTokens(themeCss);
    const rgb = (name: string) => fromHex(copy[name]);
    for (const tone of ['destructive', 'success', 'warning', 'info']) {
      expect(contrast(rgb(tone), rgb(`${tone}-ground`)), tone).toBeGreaterThanOrEqual(4.5);
    }
    for (const chalk of ['chalk', 'chalk-yellow']) {
      expect(contrast(rgb(chalk), rgb('board')), chalk).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each([
    'Inter-latin-wght.woff2',
    'Outfit-latin-wght.woff2',
    'NotoSansArabic-arabic-wght.woff2',
    'OFL-Inter.txt',
    'OFL-Outfit.txt',
    'OFL-NotoSansArabic.txt',
  ])('%s is byte-equal to src/app/fonts', (name) => {
    expect(sha256(join(login, 'resources/fonts', name))).toBe(
      sha256(join(frontend, 'src/app/fonts', name)),
    );
  });

  it.each([
    ['login', login],
    ['email', email],
  ])('%s messages: fr and ar have exactly the same keys', (_, dir) => {
    expect(propertyKeys(join(dir, 'messages/messages_ar.properties'))).toEqual(
      propertyKeys(join(dir, 'messages/messages_fr.properties')),
    );
  });

  it('myschool.css uses logical properties only', () => {
    const offenders = themeCss
      .split('\n')
      .map((line, i) => [i + 1, line] as const)
      .filter(([, line]) => PHYSICAL_CSS.test(line));
    expect(offenders).toEqual([]);
  });

  it('templates, CSS and JS reference no external URL (AC-5)', () => {
    const offenders = files(theme, /\.(ftl|css|js)$/).filter((path) =>
      /https?:\/\//.test(read(path)),
    );
    expect(offenders.map((path) => relative(theme, path))).toEqual([]);
  });

  it('login templates have no inline script, style or event handler (works with a strict CSP)', () => {
    const offenders = files(login, /\.ftl$/).filter((path) =>
      /<script(?![^>]*\ssrc=)[^>]*>|<style[\s>]|\sstyle="|\son[a-z]+="/i.test(read(path)),
    );
    expect(offenders.map((path) => relative(login, path))).toEqual([]);
  });
});
