import { isPlainDate } from './dates';

const PARTS = /^(\d{1,2})[/.\-\s](\d{1,2})[/.\-\s](\d{4})$/;
const DIGITS = /^(\d{2})(\d{2})(\d{4})$/;

const latin = (text: string) =>
  text.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660));

/** "14/3/2016", "14032016" or "2016-03-14" → "2016-03-14"; `null` while it is not a whole day. */
export function parseDay(text: string): string | null {
  const typed = latin(text).trim();
  const [, day, month, year] = PARTS.exec(typed) ?? DIGITS.exec(typed) ?? [];
  const iso = day ? `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}` : typed;
  return isPlainDate(iso) && iso >= '1900-01-01' ? iso : null;
}

/** "2016-03-14" → "14/03/2016"; anything else stays as it is. */
export const showDay = (value: string) =>
  isPlainDate(value) ? value.split('-').reverse().join('/') : value;

/** Adds the slashes while the day is typed, never while it is erased. */
export function slashDay(next: string, before: string): string {
  const typed = latin(next).replace('//', '/');
  if (typed.length <= before.length) return typed;
  return /^\d{2}(\/\d{2})?$/.test(typed) ? `${typed}/` : typed;
}
