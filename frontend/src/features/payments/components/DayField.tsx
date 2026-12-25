'use client';

import { useEffect, useRef } from 'react';
import { Input } from '@/components/ui/input';
import { useHydrated } from '@/components/use-hydrated';
import { isPlainDate } from '@/lib/dates';

/** While a year is typed, the browser gives 0002, 0020, 0202, then 2026. */
const isPlausible = (day: string) => isPlainDate(day) && day >= '2000-01-01' && day < '2100-01-01';
const PAUSE = 500;

/**
 * A day that opens another page. The browser keeps what is typed: the day is applied after a pause on
 * a complete one, on Enter, or on leaving the field; otherwise the day in use comes back.
 */
export function DayField({
  id,
  day,
  max,
  onDay,
  className,
}: {
  id: string;
  /** The day in use; empty: none. */
  day: string;
  max?: string;
  /** Empty: removed. Without `max` only. */
  onDay: (day: string) => void;
  className?: string;
}) {
  const hydrated = useHydrated();
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** The last day asked: its page may still be on its way. */
  const asked = useRef(day);

  useEffect(() => {
    asked.current = day;
    const field = input.current;
    // Changed from elsewhere (a link, "Effacer"), never under the fingers of the user.
    if (field && field !== document.activeElement) field.value = day;
  }, [day]);
  useEffect(() => () => clearTimeout(timer.current), []);

  function apply(leaving: boolean) {
    clearTimeout(timer.current);
    const field = input.current;
    if (!field) return;
    const next = field.value;
    // Half typed: the value is empty too, but the browser says that something is there.
    const removed = !next && !max && !field.validity.badInput;
    if (removed || (isPlausible(next) && (!max || next <= max))) {
      if (next === asked.current) return;
      asked.current = next;
      onDay(next);
    } else if (leaving) field.value = asked.current;
  }

  return (
    <Input
      ref={input}
      id={id}
      type="date"
      dir="ltr"
      max={max}
      defaultValue={day}
      disabled={!hydrated}
      onChange={() => {
        clearTimeout(timer.current);
        timer.current = setTimeout(() => apply(false), PAUSE);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') apply(false);
      }}
      onBlur={() => apply(true)}
      className={className}
      data-testid={id}
    />
  );
}
