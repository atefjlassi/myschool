'use client';

import { useLocale, useTranslations } from 'next-intl';
import {
  type ComponentProps,
  type KeyboardEvent,
  memo,
  type ReactNode,
  useEffect,
  useRef,
} from 'react';
import { Badge } from '@/components/ui/badge';
import { monthName, shortMonthName } from '@/features/fees/plan';
import { displayName } from '@/features/students/names';
import { Link } from '@/i18n/navigation';
import { isZero } from '@/lib/money';
import { cn } from '@/lib/utils';
import { amountText } from '../../format';
import type { GridStudent } from '../../types';
import { BEFORE, cellOf, type GridGroup, settledIn } from '../grid';
import { type BoxPlace, MonthBox, useWhat } from './MonthBox';

export type BoxHandlers = {
  isPending: (place: BoxPlace) => boolean;
  disabled: boolean;
  onPay: (place: BoxPlace) => void;
  onOpen: (place: BoxPlace) => void;
};

/** Name of the student, with what the office must know before the click. */
export function StudentHead({ row, extra }: { row: GridStudent; extra?: ReactNode }) {
  const t = useTranslations('tracking');
  const locale = useLocale();
  const { text } = displayName(row.student, locale, 'list');
  return (
    <>
      {row.student.visible ? (
        <Link
          href={`/students/${row.student.id}`}
          prefetch={false}
          data-stop
          tabIndex={-1}
          className="block truncate rounded-sm font-medium text-foreground hover:underline"
          data-testid="grid-student"
        >
          {text}
        </Link>
      ) : (
        <span className="block truncate font-medium" data-testid="grid-student">
          {text}
        </span>
      )}
      <span className="flex flex-wrap gap-x-1.5 gap-y-0.5 text-xs font-normal text-muted-foreground">
        {extra}
        {!isZero(row.late) && (
          <span className="text-destructive" data-testid="grid-late">
            {t('grid.lateAmount', { amount: amountText(row.late) })}
          </span>
        )}
        {row.rejectedCheque && <Badge variant="destructive">{t('grid.rejected')}</Badge>}
        {row.former && <Badge variant="secondary">{t('grid.former')}</Badge>}
        {!isZero(row.credit) && (
          <Badge variant="info">{t('grid.credit', { amount: amountText(row.credit) })}</Badge>
        )}
      </span>
    </>
  );
}

export function GroupHead({ group, month }: { group: GridGroup; month: string }) {
  const t = useTranslations('tracking');
  const locale = useLocale();
  const [a, n] = settledIn(group.all, month);
  return (
    <span className="flex flex-wrap items-baseline gap-x-3">
      <span className="text-base font-semibold" data-testid="grid-class">
        {group.name ?? t('grid.withoutClass')}
      </span>
      <span className="text-sm font-normal text-muted-foreground">
        {t('grid.pupils', { n: group.all.length })}
      </span>
      {n > 0 && (
        <span className="text-sm font-normal text-muted-foreground" data-testid="grid-settled">
          {t('grid.settled', { a, n, month: monthName(month, locale, false) })}
        </span>
      )}
    </span>
  );
}

const Row = memo(function Row({
  row,
  months,
  yearLabel,
  pendingMonths,
  disabled,
  onPay,
  onOpen,
}: {
  row: GridStudent;
  months: readonly string[];
  yearLabel: string;
  /** Months being saved, joined: a text, so that `memo` can compare it. */
  pendingMonths: string;
} & Pick<BoxHandlers, 'disabled' | 'onPay' | 'onOpen'>) {
  const what = useWhat(yearLabel);
  const saving = pendingMonths.split(' ');
  return (
    <tr className="group/row" data-testid="grid-row">
      <th
        scope="row"
        className="sticky inset-s-0 z-10 max-w-56 min-w-44 border-b bg-card py-1.5 ps-4! pe-2 text-start align-middle text-sm group-focus-within/row:bg-accent group-hover/row:bg-accent"
      >
        <StudentHead row={row} />
      </th>
      {months.map((month) => {
        const place = { row, month };
        return (
          <td
            key={month}
            className="min-w-20 border-b px-0.5 py-1.5 group-focus-within/row:bg-accent group-hover/row:bg-accent last:pe-4!"
          >
            <MonthBox
              place={place}
              cell={cellOf(row, month)}
              what={what(place)}
              pending={saving.includes(month)}
              disabled={disabled}
              onPay={onPay}
              onOpen={onOpen}
            />
          </td>
        );
      })}
    </tr>
  );
});

/**
 * One Tab enters the table, the arrows move inside (AC-60). Each box has two stops, the circle and the
 * amount. The `tabindex` is moved by hand: the focus changes nothing else in 200 rows.
 */
export function ArrowKeys(props: ComponentProps<'div'>) {
  const area = useRef<HTMLDivElement>(null);
  const stops = (within: Element | null | undefined) => [
    ...(within?.querySelectorAll<HTMLElement>('[data-stop]') ?? []),
  ];
  useEffect(() => {
    // After every render: a filter may have taken the current stop away.
    const root = area.current;
    if (root && !root.querySelector('[data-stop][tabindex="0"]')) {
      stops(root)[0]?.setAttribute('tabindex', '0');
    }
  });
  function onFocus(e: { target: EventTarget }) {
    const target = (e.target as HTMLElement).closest<HTMLElement>('[data-stop]');
    if (!target) return;
    for (const old of area.current?.querySelectorAll('[data-stop][tabindex="0"]') ?? []) {
      if (old !== target) old.setAttribute('tabindex', '-1');
    }
    target.setAttribute('tabindex', '0');
  }
  function onKeyDown(e: KeyboardEvent) {
    const here = (e.target as HTMLElement).closest<HTMLElement>('[data-stop]');
    const line = here?.closest('tr,li[data-line]');
    if (!here || !line || e.ctrlKey || e.metaKey || e.altKey) return;
    const mine = stops(line);
    const at = mine.indexOf(here);
    const rtl = getComputedStyle(here).direction === 'rtl';
    const forward = rtl ? 'ArrowLeft' : 'ArrowRight';
    const back = rtl ? 'ArrowRight' : 'ArrowLeft';
    let next: HTMLElement | undefined;
    if (e.key === forward) next = mine[at + 1];
    else if (e.key === back) next = mine[at - 1];
    else if (e.key === 'Home') next = mine[0];
    else if (e.key === 'End') next = mine.at(-1);
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const lines = [...(area.current?.querySelectorAll('tr,li[data-line]') ?? [])].filter((l) =>
        l.querySelector('[data-stop]'),
      );
      const other = stops(lines[lines.indexOf(line) + (e.key === 'ArrowDown' ? 1 : -1)]);
      // Counted from the end: a row may have no link on its name, or an empty month.
      next = other.at(-(mine.length - at)) ?? other[0];
    } else return;
    e.preventDefault();
    next?.focus();
    next?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  return <div ref={area} onFocus={onFocus} onKeyDown={onKeyDown} {...props} />;
}

/** Students in rows, months in columns, grouped by class (screens "Main" and "Classe-entiere"). */
export function GridTable({
  groups,
  months,
  currentMonth,
  yearLabel,
  hasBefore,
  handlers,
}: {
  groups: GridGroup[];
  months: readonly string[];
  currentMonth: string;
  yearLabel: string;
  hasBefore: boolean;
  handlers: BoxHandlers;
}) {
  const t = useTranslations('tracking');
  const locale = useLocale();
  const columns = hasBefore ? [BEFORE, ...months] : months;
  return (
    <ArrowKeys
      role="region"
      aria-label={t('grid.region')}
      className="max-h-[calc(100dvh-10rem)] overflow-auto rounded-xl"
      data-testid="grid-scroll"
    >
      <table className="w-full border-separate border-spacing-0">
        <thead>
          <tr>
            <th
              scope="col"
              className="sticky inset-s-0 top-0 z-30 border-b bg-card py-2 ps-4! text-start text-sm font-medium text-muted-foreground"
            >
              {t('grid.student')}
            </th>
            {columns.map((month) => (
              <th
                key={month}
                scope="col"
                aria-current={month === currentMonth ? 'date' : undefined}
                className={cn(
                  'sticky top-0 z-20 border-b bg-card px-1 py-2 text-center text-sm font-medium text-muted-foreground last:pe-4!',
                  month === currentMonth &&
                    'font-semibold text-foreground underline underline-offset-4',
                )}
              >
                {month === BEFORE ? t('grid.before') : shortMonthName(month, locale)}
              </th>
            ))}
          </tr>
        </thead>
        {groups.map((group) => (
          <tbody key={group.id ?? 'none'} data-testid="grid-group">
            <tr>
              <th
                scope="colgroup"
                colSpan={columns.length + 1}
                className="border-b bg-muted px-4! py-2 text-start"
              >
                <span className="sticky inset-s-4 inline-block">
                  <GroupHead group={group} month={currentMonth} />
                </span>
              </th>
            </tr>
            {group.rows.map((row) => (
              <Row
                key={row.student.id}
                row={row}
                months={columns}
                yearLabel={yearLabel}
                pendingMonths={columns
                  .filter((month) => handlers.isPending({ row, month }))
                  .join(' ')}
                disabled={handlers.disabled}
                onPay={handlers.onPay}
                onOpen={handlers.onOpen}
              />
            ))}
          </tbody>
        ))}
      </table>
    </ArrowKeys>
  );
}
