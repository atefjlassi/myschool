'use client';

import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Input } from '@/components/ui/input';
import { useStaffName } from '@/features/payments/components/bits';
import { ltr } from '@/features/payments/format';
import { MatriculeText } from '@/features/students/components/bits';
import { displayName } from '@/features/students/names';
import { Link } from '@/i18n/navigation';
import { formatDay } from '@/lib/dates';
import type { Typed, TypedError } from '../typed';
import type { OpeningBalanceEffect, OpeningBalanceRow, OpeningBalanceStudent } from '../types';
import { EffectText } from './parts';

export const LINE_COLUMNS = 'md:grid-cols-[1.4fr_1fr_1fr_1.8fr]';

/** A student: what was still owed or paid ahead, and what it gives. A card on a phone. */
export function StudentLine({
  row,
  value,
  disabled,
  month,
  mistake,
  refusal,
  onType,
  typedRow,
  typedEffect,
}: {
  row: OpeningBalanceStudent;
  value: Typed;
  disabled: boolean;
  /** First month billed, in words. */
  month: string;
  mistake: TypedError | null;
  /** Code of the API for this line. */
  refusal: string | null;
  onType: (value: Typed) => void;
  /** `null`: the same as saved. */
  typedRow: OpeningBalanceRow | null;
  typedEffect: OpeningBalanceEffect | undefined;
}) {
  const t = useTranslations('openingBalances');
  const locale = useLocale();
  const staffName = useStaffName();
  const { student, balance } = row;
  const { text: name } = displayName(student, locale);
  const id = `opening-${student.id}`;
  const error = mistake
    ? t(mistake === 'both' ? 'error.both' : 'error.amount')
    : refusal && t(refusal === 'payment.refunded' ? 'error.refunded' : 'error.changed');

  const field = (key: 'owed' | 'ahead') => (
    <div className="flex min-w-0 flex-col justify-end gap-1">
      <label htmlFor={`${id}-${key}`} className="md:sr-only">
        <span className="font-medium">{t(key)}</span>
        <span className="sr-only"> {name}</span>
        <span className="block text-sm text-muted-foreground">{t(`${key}For`, { month })}</span>
      </label>
      <Input
        id={`${id}-${key}`}
        dir="ltr"
        inputMode="decimal"
        autoComplete="off"
        className="text-end tabular-nums max-md:h-11"
        value={value[key]}
        disabled={disabled}
        onChange={(e) => onType({ ...value, [key]: e.target.value })}
        aria-invalid={mistake === 'both' || mistake === key ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        data-testid={`opening-${key}`}
      />
    </div>
  );

  let gives: ReactNode;
  if (error) {
    gives = (
      <span id={`${id}-error`} className="text-destructive" data-testid="opening-line-error">
        {error}
      </span>
    );
  } else if (typedRow) {
    gives = typedEffect ? (
      <EffectText kind={typedRow.kind ?? null} effect={typedEffect} />
    ) : (
      <span className="text-muted-foreground">{t('effect.loading')}</span>
    );
  } else if (balance && row.effect) {
    gives = (
      <>
        <EffectText kind={balance.kind} effect={row.effect} />
        <span className="basis-full text-sm text-muted-foreground">
          {t('recorded', {
            date: ltr(formatDay(balance.recordedAt)),
            name: staffName(balance.recordedBy),
          })}
        </span>
      </>
    );
  } else {
    gives = <span className="text-muted-foreground">{t('effect.none')}</span>;
  }

  return (
    <li
      className={`grid grid-cols-2 items-center gap-x-4 gap-y-3 py-3 ${LINE_COLUMNS}`}
      data-testid="opening-line"
      data-student={student.matricule}
    >
      <span className="col-span-2 flex min-w-0 flex-col md:col-span-1">
        <Link
          href={`/students/${student.id}`}
          prefetch={false}
          className="inline-flex items-center self-start font-medium hover:underline max-md:min-h-11"
        >
          <bdi>{name}</bdi>
        </Link>
        <span className="text-sm text-muted-foreground">
          <MatriculeText value={student.matricule} />
        </span>
      </span>
      {field('owed')}
      {field('ahead')}
      <span
        className="col-span-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 md:col-span-1"
        data-testid="opening-gives"
      >
        {gives}
      </span>
    </li>
  );
}
