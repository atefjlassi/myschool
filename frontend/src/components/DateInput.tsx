'use client';

import { CalendarIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ComponentProps, lazy, Suspense, useState } from 'react';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { parseDay, showDay, slashDay } from '@/lib/day-text';

const DayCalendar = lazy(() => import('./DayCalendar'));

/**
 * A day, typed ("14/03/2016") or chosen in a calendar. Values are plain dates (`YYYY-MM-DD`). While a
 * day is half typed the value is empty; left half typed, it is the text itself, which no form accepts.
 */
export function DateInput({
  value,
  defaultValue = '',
  onValueChange,
  onDay,
  min,
  max,
  name,
  disabled,
  required,
  className,
  onFocus,
  onBlur,
  ...input
}: {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  /** Only whole days, and an emptied field. A half typed one goes back to `value` when it is left. */
  onDay?: (day: string) => void;
  /** With `onDay`: the field cannot stay empty. */
  required?: boolean;
} & Omit<ComponentProps<'input'>, 'type' | 'value' | 'defaultValue' | 'onChange'>) {
  const t = useTranslations('common.day');
  const start = value ?? defaultValue;
  const [text, setText] = useState(showDay(start));
  const [seen, setSeen] = useState(start);
  const [open, setOpen] = useState(false);
  const [typing, setTyping] = useState(false);
  const day = parseDay(text);
  const allowed = (d: string) => (!min || d >= String(min)) && (!max || d <= String(max));

  if (value !== undefined && value !== seen) {
    setSeen(value);
    // The page of a day asked before comes while the next one is typed.
    if (value !== (day ?? '') && !(typing && onDay)) setText(showDay(value));
  }

  function write(next: string) {
    setText(next);
    const whole = parseDay(next);
    onValueChange?.(whole ?? '');
    if (whole ? allowed(whole) : !next && !required) onDay?.(whole ?? '');
  }

  function leave() {
    if (day && (!onDay || allowed(day))) setText(showDay(day));
    else if (onDay && (text || required)) setText(showDay(value ?? ''));
    else if (text) onValueChange?.(text);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <InputGroup className={className}>
        <InputGroupInput
          {...input}
          dir="ltr"
          inputMode="numeric"
          autoComplete="off"
          className="text-start rtl:text-end"
          placeholder={t('placeholder')}
          disabled={disabled}
          value={text}
          onChange={(e) => write(slashDay(e.target.value, text))}
          // Reached by a click or by the keyboard, the day is replaced by what is typed.
          onMouseDown={(e) => {
            if (document.activeElement === e.currentTarget) return;
            e.preventDefault();
            e.currentTarget.focus();
          }}
          onFocus={(e) => {
            e.currentTarget.select();
            setTyping(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setTyping(false);
            leave();
            onBlur?.(e);
          }}
        />
        {name && <input type="hidden" name={name} value={day ?? text} />}
        <InputGroupAddon align="inline-end" className="py-0">
          <PopoverTrigger
            disabled={disabled}
            render={<InputGroupButton size="icon-xs" aria-label={t('open')} />}
          >
            <CalendarIcon />
          </PopoverTrigger>
        </InputGroupAddon>
      </InputGroup>
      <PopoverContent
        align="end"
        initialFocus={false}
        className="w-auto p-1"
        aria-label={t('open')}
      >
        <Suspense fallback={<div className="size-72" />}>
          <DayCalendar
            value={day ?? ''}
            min={min === undefined ? undefined : String(min)}
            max={max === undefined ? undefined : String(max)}
            onPick={(picked) => {
              write(showDay(picked));
              setOpen(false);
            }}
          />
        </Suspense>
      </PopoverContent>
    </Popover>
  );
}
