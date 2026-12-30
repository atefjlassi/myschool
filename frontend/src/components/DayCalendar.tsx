'use client';

import { useLocale } from 'next-intl';
import { arTN, fr } from 'react-day-picker/locale';
import { Calendar } from '@/components/ui/calendar';
import { isPlainDate, todayInTunis } from '@/lib/dates';

const FIRST_YEAR = 1990;
const YEARS_AHEAD = 10;

function toDate(day: string): Date {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date);
}

const two = (n: number) => String(n).padStart(2, '0');
const toDay = (date: Date) =>
  `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;

/** Month of a day field, with lists for the month and the year. Weeks start on Monday, as in Tunisia. */
export default function DayCalendar({
  value,
  min,
  max,
  onPick,
}: {
  value: string;
  min?: string;
  max?: string;
  onPick: (day: string) => void;
}) {
  const locale = useLocale();
  const today = todayInTunis();
  const selected = isPlainDate(value) ? toDate(value) : undefined;
  const nearest = max && today > max ? max : min && today < min ? min : today;
  const year = Number(today.slice(0, 4));
  const first = min ? toDate(min) : new Date(FIRST_YEAR, 0, 1);
  const last = max ? toDate(max) : new Date(year + YEARS_AHEAD, 11, 31);
  return (
    <Calendar
      autoFocus
      required
      mode="single"
      locale={locale === 'ar' ? arTN : fr}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      weekStartsOn={1}
      today={toDate(today)}
      selected={selected}
      defaultMonth={selected ?? toDate(nearest)}
      startMonth={selected && selected < first ? selected : first}
      endMonth={selected && selected > last ? selected : last}
      disabled={[...(min ? [{ before: first }] : []), ...(max ? [{ after: last }] : [])]}
      onSelect={(date) => onPick(toDay(date))}
    />
  );
}
