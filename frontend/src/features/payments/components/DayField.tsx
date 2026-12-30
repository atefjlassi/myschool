'use client';

import { useState } from 'react';
import { DateInput } from '@/components/DateInput';
import { useHydrated } from '@/components/use-hydrated';

/** A day that opens another page, as soon as it is whole; half typed, the day in use comes back. */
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
  /** The last day asked: its page may still be on its way. */
  const [asked, setAsked] = useState(day);
  const [seen, setSeen] = useState(day);
  if (day !== seen) {
    setSeen(day);
    setAsked(day);
  }

  return (
    <DateInput
      id={id}
      value={asked}
      max={max}
      required={max !== undefined}
      disabled={!hydrated}
      onDay={(next) => {
        if (next === asked) return;
        setAsked(next);
        onDay(next);
      }}
      className={className}
      data-testid={id}
    />
  );
}
