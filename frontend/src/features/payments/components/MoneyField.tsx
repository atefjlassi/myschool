'use client';

import { useTranslations } from 'next-intl';
import type { ComponentProps, ReactNode } from 'react';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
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
    <FieldError id={id} role={undefined} data-testid={id}>
      {children}
    </FieldError>
  );
}

/** Labelled input of the money forms, its message right below. */
export function MoneyField({
  id,
  label,
  value,
  onValueChange,
  error,
  className,
  ...input
}: {
  id: string;
  label: ReactNode;
  value: string;
  onValueChange: (value: string) => void;
  /** Translated. */
  error?: string;
} & Omit<ComponentProps<'input'>, 'id' | 'value' | 'onChange'>) {
  return (
    <Field data-invalid={error ? true : undefined} className={cn('min-w-0', className)}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        data-testid={id}
        dir="ltr"
        autoComplete="off"
        {...input}
      />
      <ErrorText id={`${id}-error`}>{error}</ErrorText>
    </Field>
  );
}
