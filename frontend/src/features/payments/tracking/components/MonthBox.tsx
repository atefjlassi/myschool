'use client';

import { Button as Press } from '@base-ui/react/button';
import { CheckIcon, CircleAlertIcon, HourglassIcon, LoaderCircleIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { monthName } from '@/features/fees/plan';
import { cn } from '@/lib/utils';
import { amountText, personText } from '../../format';
import type { GridCell, GridStudent } from '../../types';
import { BEFORE, boxAmount, filled, isCovered, isSettled } from '../grid';

/**
 * A box of the payment table (F-106 AC-46): the same states and colours as `YearStrip` (ADR-0023), with two
 * places to press. The circle marks the month paid; the amount opens the window. On a settled month both
 * open the details: a click never cancels (AC-52).
 */
type Look = 'paid' | 'covered' | 'late' | 'open';
const lookOf = (cell: GridCell): Look =>
  isSettled(cell)
    ? isCovered(cell)
      ? 'covered'
      : 'paid'
    : cell.label === 'LATE'
      ? 'late'
      : 'open';

const BOX: Record<Look, string> = {
  paid: 'border-success/45 bg-success/12 text-success',
  covered: 'border-dashed border-success/70 bg-card text-success',
  // Late is strong, the future is quiet (README, choice 14).
  late: 'border-destructive bg-destructive/10 text-destructive',
  open: 'border-input bg-card text-foreground',
};

export type BoxPlace = { row: GridStudent; month: string };

/** "octobre · Ben Salah Meriem", for the names of the buttons and the messages. */
export function useWhat(yearLabel: string) {
  const t = useTranslations('tracking');
  const locale = useLocale();
  return ({ row, month }: BoxPlace) =>
    t('grid.what', {
      month:
        month === BEFORE
          ? t('grid.beforeYear', { year: `\u2066${yearLabel}\u2069` })
          : monthName(month, locale, false),
      student: personText(row.student, locale),
    });
}

export function MonthBox({
  place,
  cell,
  what,
  pending,
  large = false,
  wide = false,
  disabled = false,
  onPay,
  onOpen,
}: {
  place: BoxPlace;
  cell: GridCell | undefined;
  /** Text of `useWhat`. */
  what: string;
  pending: boolean;
  /** Tablet and phone: places of 48 px (AC-60). */
  large?: boolean;
  /** Three decimals: there is room for one month only. */
  wide?: boolean;
  /** Before hydration. */
  disabled?: boolean;
  onPay: (place: BoxPlace) => void;
  onOpen: (place: BoxPlace) => void;
}) {
  const t = useTranslations('tracking');
  const tp = useTranslations('payments');
  if (!cell?.label) {
    return (
      <div
        className={cn(
          'flex items-center justify-center rounded-md border border-dashed text-muted-foreground',
          large ? 'h-12' : 'h-9',
        )}
      >
        <span aria-hidden>–</span>
        <span className="sr-only">{t('grid.none', { what })}</span>
      </div>
    );
  }
  const look = lookOf(cell);
  const settled = look === 'paid' || look === 'covered';
  const part = filled(cell);
  const amount = settled ? cell.total : cell.left;
  const label = look === 'covered' ? t('grid.covered') : tp(`label.${cell.label}`);
  const state = t(!settled && part > 0 ? 'grid.statePartly' : 'grid.state', {
    what,
    label,
    amount: amountText(amount),
  });
  const press =
    'outline-none focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset disabled:pointer-events-none';
  return (
    <div
      className={cn(
        'relative flex items-stretch overflow-hidden rounded-md border transition-colors duration-300',
        BOX[look],
        large ? 'h-12' : 'h-9',
      )}
      data-testid={`box-${place.month}`}
      data-label={cell.label}
      data-pending={pending || undefined}
    >
      <Press
        type="button"
        data-stop
        tabIndex={-1}
        disabled={disabled}
        aria-disabled={pending || undefined}
        aria-label={
          pending ? t('grid.saving', { what }) : t(settled ? 'grid.details' : 'grid.pay', { what })
        }
        onClick={() => onPay(place)}
        className={cn(
          press,
          'flex shrink-0 items-center justify-center hover:bg-current/10',
          large ? 'w-12' : 'w-7',
        )}
        data-testid="box-circle"
      >
        {pending ? (
          <LoaderCircleIcon
            aria-hidden
            className={cn('animate-spin', large ? 'size-6' : 'size-4')}
          />
        ) : look === 'covered' ? (
          <HourglassIcon aria-hidden className={large ? 'size-5' : 'size-4'} />
        ) : (
          <span
            aria-hidden
            className={cn(
              'flex items-center justify-center rounded-full border-current',
              large ? 'size-6 border-2' : 'size-4 border-[1.5px]',
            )}
          >
            {look === 'paid' && <CheckIcon className={large ? 'size-4' : 'size-3'} />}
          </span>
        )}
      </Press>
      <Press
        type="button"
        data-stop
        tabIndex={-1}
        disabled={disabled}
        aria-label={state}
        aria-haspopup="dialog"
        onClick={() => onOpen(place)}
        className={cn(
          press,
          'flex min-w-0 flex-1 items-center justify-end gap-1 pe-1.5 font-medium whitespace-nowrap tabular-nums hover:bg-current/10',
          large ? 'text-base' : 'text-[13px]',
        )}
        data-testid="box-amount"
      >
        {look === 'late' && <CircleAlertIcon aria-hidden className="size-3 shrink-0" />}
        <bdi dir="ltr">{wide ? amountText(amount) : boxAmount(amount)}</bdi>
      </Press>
      {!settled && part > 0 && (
        <span
          aria-hidden
          style={{ transform: `scaleX(${part / 100})` }}
          className="pointer-events-none absolute inset-x-0 bottom-0 h-1 origin-left bg-success rtl:origin-right"
        />
      )}
    </div>
  );
}

/** What the boxes mean (README, choice 5). */
export function BoxLegend() {
  const t = useTranslations('tracking');
  const tp = useTranslations('payments');
  const items = [
    { look: 'paid', icon: CheckIcon, text: tp('label.PAID') },
    { look: 'covered', icon: HourglassIcon, text: t('grid.covered') },
    { look: 'late', icon: CircleAlertIcon, text: tp('label.LATE') },
    { look: 'open', icon: null, text: tp('label.UPCOMING') },
  ] as const;
  return (
    <ul
      aria-label={t('grid.legend')}
      className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground"
      data-testid="grid-legend"
    >
      {items.map(({ look, icon: Icon, text }) => (
        <li key={look} className="flex items-center gap-1.5">
          <span
            aria-hidden
            className={cn(
              'flex size-4 items-center justify-center rounded-[4px] border',
              BOX[look],
            )}
          >
            {Icon && <Icon className="size-2.5" />}
          </span>
          {text}
        </li>
      ))}
      <li className="flex items-center gap-1.5">
        <span aria-hidden className="h-1 w-4 rounded-full bg-success" />
        {t('grid.partly')}
      </li>
    </ul>
  );
}
