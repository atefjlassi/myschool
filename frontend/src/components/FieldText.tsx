'use client';

import { useTranslations } from 'next-intl';
import type { ComponentProps } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RequiredMark } from './RequiredLegend';

/**
 * Controlled labelled input with its translated field error and an optional hint. AR inputs get
 * `dir="rtl"` from the caller (bilingual fields side by side).
 */
export function FieldText({
  id,
  label,
  value,
  onValueChange,
  error,
  hint,
  optional = false,
  required = false,
  ...input
}: {
  id: string;
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  /** Field code, e.g. `validation.required`. */
  error?: string;
  hint?: string;
  optional?: boolean;
  /** Visible "*" + `aria-required` (pair it with `RequiredLegend` once per form). */
  required?: boolean;
} & Omit<ComponentProps<'input'>, 'id' | 'value' | 'onChange'>) {
  const t = useTranslations('setup');
  const describedBy = [error ? `${id}-error` : null, hint ? `${id}-hint` : null]
    .filter(Boolean)
    .join(' ');
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>
        {label}
        {required && <RequiredMark />}
        {optional && (
          <span className="text-xs font-normal text-gray-600">({t('common.optional')})</span>
        )}
      </Label>
      <Input
        id={id}
        aria-required={required || undefined}
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        {...input}
      />
      {hint && (
        <p id={`${id}-hint`} className="text-xs text-gray-600 dark:text-gray-400">
          {hint}
        </p>
      )}
      <FieldErrorText id={`${id}-error`} code={error} testId={`${id}-error`} />
    </div>
  );
}

/** Translated field error (`errors.fields.*`, e.g. `term.overlap`), or nothing. */
export function FieldErrorText({
  id,
  code,
  testId,
}: {
  id?: string;
  code?: string;
  testId?: string;
}) {
  const tf = useTranslations('errors.fields');
  if (!code) return null;
  return (
    <p id={id} data-testid={testId} className="text-sm text-red-700 dark:text-red-400">
      {tf.has(code) ? tf(code as 'validation.invalid') : tf('validation.invalid')}
    </p>
  );
}
