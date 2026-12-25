/**
 * Amounts in TND with 3 decimals (millimes). The API sends and receives them as text (`"280.000"`):
 * they stay text here, so no binary float ever touches money. Written `252,000 DT` in French and
 * `252,000 د.ت` in Arabic, digits always left to right.
 */
const AMOUNT = /^(-?)(\d{1,12})\.(\d{3})$/;
const TYPED = /^\d{1,9}(?:[.,]\d{1,3})?$/;
// Not the thin space (U+202F): in our font `1 822,500` would read `1822,500`.
const GROUP = '\u00a0';
const UNIT = { fr: 'DT', ar: 'د.ت' } as const;

/** `"-674936.000"` → `"−674 936,000"`, without the unit. */
export function formatAmount(value: string): string {
  const m = AMOUNT.exec(value);
  if (!m) return value;
  return `${m[1] ? '\u2212' : ''}${m[2].replace(/\B(?=(\d{3})+$)/g, GROUP)},${m[3]}`;
}

/** With the unit, for sentences and totals: `"252.000"` → `"252,000 DT"`. */
export function formatMoney(value: string, locale: string): string {
  // Isolates: the digits keep their order inside an Arabic sentence.
  return `\u2066${formatAmount(value)}\u2069\u00a0${locale === 'ar' ? UNIT.ar : UNIT.fr}`;
}

/** A difference always shows its sign: `"28.000"` → `"+28,000 DT"`. */
export function formatDifference(value: string, locale: string): string {
  const zero = isZero(value);
  const text = formatMoney(value, locale);
  return zero || value.startsWith('-') ? text : text.replace('\u2066', '\u2066+');
}

export const isZero = (value: string) => /^-?0+\.0+$/.test(value);

/** Exact sum of API amounts, in whole millimes: `["1.500", "-0.500"]` → `"1.000"`. */
export function sumAmounts(values: readonly string[]): string {
  const total = values.reduce((sum, v) => sum + BigInt(v.replace('.', '')), BigInt(0));
  const digits = String(total < 0 ? -total : total).padStart(4, '0');
  return `${total < 0 ? '-' : ''}${digits.slice(0, -3)}.${digits.slice(-3)}`;
}

const millimes = (value: string) => BigInt(value.replace('.', ''));

/** Exact `a − b`: `("622.000", "68.500")` → `"553.500"`. */
export const subtractAmounts = (a: string, b: string): string =>
  sumAmounts([a, b.startsWith('-') ? b.slice(1) : `-${b}`]);

/** Negative, zero or positive, like a sort function; exact. */
export function compareAmounts(a: string, b: string): number {
  const [x, y] = [millimes(a), millimes(b)];
  return x < y ? -1 : x > y ? 1 : 0;
}

/** What a user types (`280`, `280,5`, `1 200.500`) → `"280.000"`; `null` when it is not an amount. */
export function parseAmount(typed: string): string | null {
  const text = typed.replace(/[\s\u00a0\u202f]/g, '');
  if (!TYPED.test(text)) return null;
  const [whole, decimals = ''] = text.replace(',', '.').split('.');
  return `${whole.replace(/^0+(?=\d)/, '')}.${decimals.padEnd(3, '0')}`;
}

/** The API value as a user would type it: `"280.000"` → `"280"`, `"280.500"` → `"280,500"`. */
export function editableAmount(value: string): string {
  return value.replace(/\.000$/, '').replace('.', ',');
}
