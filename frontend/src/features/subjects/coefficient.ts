/**
 * Coefficients (F-201 AC-7): text from the API ("1.5"), written with a comma in both languages. Sums are made on whole
 * hundredths, never on floating numbers.
 */
const TYPED = /^\d{1,2}(?:[.,]\d{1,2})?$/;
const MAX = 2000;

function hundredths(value: string): number {
  const [whole, decimals = ''] = value.split('.');
  return Number(whole) * 100 + Number(decimals.padEnd(2, '0'));
}

/** What is typed, as the API takes it: `null` when empty, `undefined` when it is not a coefficient. */
export function parseCoefficient(typed: string): string | null | undefined {
  const text = typed.trim();
  if (text === '') return null;
  if (!TYPED.test(text)) return undefined;
  const value = text.replace(',', '.');
  const n = hundredths(value);
  return n > 0 && n <= MAX ? value : undefined;
}

export const showCoefficient = (value: string | null | undefined): string =>
  (value ?? '').replace('.', ',');

export function sameCoefficient(a: string | null, b: string | null): boolean {
  return a === null || b === null ? a === b : hundredths(a) === hundredths(b);
}

/** Sum of what is there, ready to show. */
export function totalCoefficient(values: readonly (string | null | undefined)[]): string {
  const sum = values.reduce((n, v) => n + (v ? hundredths(v) : 0), 0);
  const decimals = String(sum % 100)
    .padStart(2, '0')
    .replace(/0+$/, '');
  return `${Math.floor(sum / 100)}${decimals ? `,${decimals}` : ''}`;
}
