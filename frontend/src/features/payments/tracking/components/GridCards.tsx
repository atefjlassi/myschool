'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { monthName, shortMonthName } from '@/features/fees/plan';
import { cn } from '@/lib/utils';
import type { GridStudent } from '../../types';
import { BEFORE, cellOf, type GridGroup, settledIn, threeMonths } from '../grid';
import { ArrowKeys, type BoxHandlers, StudentHead } from './GridTable';
import { MonthBox, useWhat } from './MonthBox';

/**
 * Under 1280 px (screens "Telephone" and "Tablette"): the students as a list, with one month on a phone
 * and three on a tablet, and places of 48 px to press (AC-60).
 */
export function GridCards({
  groups,
  months,
  currentMonth,
  month,
  onMonth,
  yearLabel,
  hasBefore,
  handlers,
}: {
  groups: GridGroup[];
  months: readonly string[];
  currentMonth: string;
  /** The month chosen. */
  month: string;
  onMonth: (month: string) => void;
  yearLabel: string;
  hasBefore: boolean;
  handlers: BoxHandlers;
}) {
  const t = useTranslations('tracking');
  const locale = useLocale();
  const what = useWhat(yearLabel);
  const choices = hasBefore ? [BEFORE, ...months] : months;
  const three = threeMonths(choices, month);
  const nameOf = (m: string, short = false) =>
    m === BEFORE
      ? t('grid.before')
      : short
        ? shortMonthName(m, locale)
        : monthName(m, locale, false);
  const all = groups.flatMap((g) => g.all);
  const [a, n] = settledIn(all, month);
  /** On a tablet, the other two months; on a phone, the chosen one only. */
  const side = (m: string) => cn('min-w-0', m !== month && 'max-md:hidden');

  return (
    <div className="flex flex-col gap-3">
      <MonthChooser choices={choices} month={month} onMonth={onMonth} nameOf={nameOf} />
      <p className="flex flex-wrap items-baseline justify-between gap-x-3 px-4">
        <strong className="font-semibold first-letter:uppercase md:sr-only">{nameOf(month)}</strong>
        {n > 0 && (
          <span className="text-sm text-muted-foreground" data-testid="grid-settled">
            {t('grid.settledShort', { a, n })}
          </span>
        )}
      </p>
      <div aria-hidden className="flex items-center gap-2 border-b px-4 pb-2 max-md:hidden">
        <span className="flex-1 text-sm text-muted-foreground">{t('grid.student')}</span>
        {three.map((m) => (
          <span
            key={m}
            className={cn(
              'w-32 text-center text-sm text-muted-foreground first-letter:uppercase',
              m === currentMonth && 'font-semibold text-foreground',
            )}
          >
            {nameOf(m)}
          </span>
        ))}
      </div>
      <ArrowKeys>
        {groups.map((group) => (
          <section key={group.id ?? 'none'} data-testid="grid-group">
            <h2 className="bg-muted px-4 py-2 font-semibold" data-testid="grid-class">
              {group.name ?? t('grid.withoutClass')}
            </h2>
            <ul>
              {group.rows.map((row: GridStudent) => (
                <li
                  key={row.student.id}
                  data-line
                  className="flex items-center gap-2 border-b px-4 py-2 last:border-0"
                  data-testid="grid-row"
                >
                  <div className="min-w-0 flex-1 text-sm">
                    <StudentHead row={row} />
                  </div>
                  {three.map((m) => {
                    const place = { row, month: m };
                    return (
                      <div key={m} className={cn('w-36 shrink-0 md:w-32', side(m))}>
                        <MonthBox
                          place={place}
                          cell={cellOf(row, m)}
                          what={what(place)}
                          pending={handlers.isPending(place)}
                          large
                          disabled={handlers.disabled}
                          onPay={handlers.onPay}
                          onOpen={handlers.onOpen}
                        />
                      </div>
                    );
                  })}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </ArrowKeys>
    </div>
  );
}

function MonthChooser({
  choices,
  month,
  onMonth,
  nameOf,
}: {
  choices: readonly string[];
  month: string;
  onMonth: (month: string) => void;
  nameOf: (month: string, short?: boolean) => string;
}) {
  const t = useTranslations('tracking');
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // The chosen month starts in view: the row scrolls sideways on a phone.
    const box = row.current;
    const on = box?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!box || !on) return;
    const [a, b] = [on.getBoundingClientRect(), box.getBoundingClientRect()];
    if (a.left < b.left) box.scrollLeft += a.left - b.left;
    else if (a.right > b.right) box.scrollLeft += a.right - b.right;
  }, [month]);
  return (
    <div
      ref={row}
      role="group"
      aria-label={t('grid.months')}
      className="flex gap-1.5 overflow-x-auto px-4 pt-4 pb-1"
      data-testid="grid-months"
    >
      {choices.map((m) => (
        <Button
          key={m}
          type="button"
          size="lg"
          variant={m === month ? 'default' : 'outline'}
          aria-pressed={m === month}
          aria-label={nameOf(m)}
          className="h-11 shrink-0"
          onClick={() => onMonth(m)}
          data-testid={`month-${m}`}
        >
          {nameOf(m, true)}
        </Button>
      ))}
    </div>
  );
}
