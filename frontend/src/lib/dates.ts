/**
 * Dates for FR/AR UIs: `fr-TN` / `ar-TN` with Latin digits (frontend/CLAUDE.md), times in
 * Africa/Tunis. Plain dates (`YYYY-MM-DD`, e.g. `planExpiresOn`) are calendar dates: they are
 * formatted in UTC so no time zone can shift them by a day.
 */
export const TIME_ZONE = 'Africa/Tunis';

const PLAIN_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function intlLocale(locale: string): string {
  return locale === 'ar' ? 'ar-TN' : 'fr-TN';
}

export function isPlainDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const m = PLAIN_DATE.exec(value);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === value;
}

function plainDateUtc(value: string): Date {
  return new Date(`${value}T00:00:00Z`);
}

/** `2027-09-30` → "30 septembre 2027" / "30 سبتمبر 2027". */
export function formatPlainDate(value: string, locale: string): string {
  if (!isPlainDate(value)) return value;
  return new Intl.DateTimeFormat(intlLocale(locale), {
    dateStyle: 'long',
    timeZone: 'UTC',
    numberingSystem: 'latn',
  }).format(plainDateUtc(value));
}

/** `2026-12-22` → "mardi 22 décembre 2026" / "الثلاثاء، 22 ديسمبر 2026". */
export function formatWeekday(value: string, locale: string): string {
  if (!isPlainDate(value)) return value;
  return new Intl.DateTimeFormat(intlLocale(locale), {
    dateStyle: 'full',
    timeZone: 'UTC',
    numberingSystem: 'latn',
  }).format(plainDateUtc(value));
}

/** Day of an instant in Tunis, the same in both languages (shown LTR): "22/12/2026". */
export function formatDay(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return todayInTunis(date).split('-').reverse().join('/');
}

/** Instant (ISO date-time) in Tunis time, e.g. "15/12/2026 14:03". */
export function formatDateTime(value: string, locale: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(intlLocale(locale), {
    dateStyle: 'short',
    timeStyle: 'short',
    hourCycle: 'h23',
    timeZone: TIME_ZONE,
    numberingSystem: 'latn',
  }).format(date);
}

/** Today's calendar date in Tunis (`YYYY-MM-DD`). */
export function todayInTunis(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** Whole days from `from` to `to` (plain dates); negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round((plainDateUtc(to).getTime() - plainDateUtc(from).getTime()) / 86_400_000);
}

/** Completed years on `today` (plain dates); a 29 February birthday counts from 1 March. */
export function ageOn(birthDate: string, today: string): number {
  const years = Number(today.slice(0, 4)) - Number(birthDate.slice(0, 4));
  return Math.max(0, today.slice(5) < birthDate.slice(5) ? years - 1 : years);
}

/** Adds days to a plain date. */
export function addDays(value: string, days: number): string {
  const d = plainDateUtc(value);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Start of a Tunis calendar day as an ISO instant (Tunisia is UTC+1 all year, no DST since 2009).
 * Used for the audit date filters (`from` inclusive, `to` exclusive).
 */
export function tunisDayStart(value: string): string {
  return `${value}T00:00:00+01:00`;
}
