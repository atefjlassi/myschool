import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The colours of globals.css, for the tests that check contrast and the Keycloak copy. */
const css = readFileSync(join(__dirname, '../app/globals.css'), 'utf8');

export type Rgb = [number, number, number];

const block = (selector: string) => css.slice(css.indexOf(`\n${selector} {`)).split('\n}')[0];

export function themeNumbers(selector: string): Record<string, number> {
  return Object.fromEntries(
    [...block(selector).matchAll(/--([\w-]+): ([\d.]+);/g)].map(([, name, n]) => [name, Number(n)]),
  );
}

export function themeTokens(selector: string): Record<string, Rgb> {
  return Object.fromEntries(
    [...block(selector).matchAll(/--([\w-]+): oklch\(([\d.]+) ([\d.]+) ([\d.]+)\);/g)].map(
      ([, name, l, c, h]) => [name, toLinearRgb(Number(l), Number(c), Number(h))],
    ),
  );
}

export function toLinearRgb(lightness: number, chroma: number, hue: number): Rgb {
  const a = chroma * Math.cos((hue * Math.PI) / 180);
  const b = chroma * Math.sin((hue * Math.PI) / 180);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((channel) => Math.min(1, Math.max(0, channel))) as Rgb;
}

const encode = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const decode = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** `color/alpha` painted over `ground`, blended like the browser does. */
export function tint(color: Rgb, ground: Rgb, alpha: number): Rgb {
  return color.map((c, i) => decode(encode(c) * alpha + encode(ground[i]) * (1 - alpha))) as Rgb;
}

const luminance = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

export function contrast(a: Rgb, b: Rgb): number {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

export function toHex(color: Rgb): string {
  return `#${color
    .map((c) =>
      Math.round(encode(c) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

export function fromHex(hex: string): Rgb {
  return [1, 3, 5].map((i) => decode(parseInt(hex.slice(i, i + 2), 16) / 255)) as Rgb;
}
