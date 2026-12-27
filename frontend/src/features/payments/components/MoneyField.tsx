'use client';

import { useTranslations } from 'next-intl';
import type { ComponentProps, ReactNode } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { dayText } from '../format';

/** Text of a `payments.error.*` code; the first date allowed is in the sentence (AC-11). */
export function useErrorText(earliest?: string) {
  const t = useTranslations('payments');
  return (code: string): string => {
    if (code === 'old' || code === 'beforePayment') {
      return t(`error.${code}`, { date: earliest ? dayText(earliest) : '' });
    }
    return t.has(`error.${code}`) ? t(`error.${code}` as 'error.invalid') : t('error.invalid');
  };
}

export function ErrorText({ id, children }: { id: string; children?: ReactNode }) {
  if (!children) return null;
  return (
    <p id={id} data-testid={id} className="text-sm text-red-700 dark:text-red-400">
      {children}
    </p>
  );
}

/** Labelled input of the money forms: 44 px high, its message right below. */
export function MoneyField({
  id,
  label,
  value,
  onValueChange,
  error,
  className,
  inputClassName,
  ...input
}: {
  id: string;
  label: ReactNode;
  value: string;
  onValueChange: (value: string) => void;
  /** Translated. */
  error?: string;
  inputClassName?: string;
} & Omit<ComponentProps<'input'>, 'id' | 'value' | 'onChange'>) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        data-testid={id}
        dir="ltr"
        autoComplete="off"
        className={inputClassName}
        {...input}
      />
      <ErrorText id={`${id}-error`}>{error}</ErrorText>
    </div>
  );
}
