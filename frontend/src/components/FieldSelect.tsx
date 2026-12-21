'use client';

import { useTranslations } from 'next-intl';
import type { ComponentProps } from 'react';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { FieldErrorText } from './FieldText';
import { RequiredMark } from './RequiredLegend';

/** Controlled labelled native select, same shape as `FieldText`. */
export function FieldSelect({
  id,
  label,
  value,
  onValueChange,
  options,
  placeholder,
  error,
  errorMessage,
  hint,
  optional = false,
  required = false,
  ...select
}: {
  id: string;
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
  /** First, empty option ("Choisir…"). */
  placeholder?: string;
  error?: string;
  errorMessage?: string;
  hint?: string;
  optional?: boolean;
  /** Visible "*" + `aria-required` (pair it with `RequiredLegend` once per form). */
  required?: boolean;
} & Omit<ComponentProps<'select'>, 'id' | 'value' | 'onChange'>) {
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
          <span className="text-xs font-normal text-gray-500">({t('common.optional')})</span>
        )}
      </Label>
      <NativeSelect
        id={id}
        aria-required={required || undefined}
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        {...select}
      >
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </NativeSelect>
      {hint && (
        <p id={`${id}-hint`} className="text-xs text-gray-500 dark:text-gray-400">
          {hint}
        </p>
      )}
      {errorMessage && error ? (
        <p id={`${id}-error`} data-testid={`${id}-error`} className="text-sm text-red-600">
          {errorMessage}
        </p>
      ) : (
        <FieldErrorText id={`${id}-error`} code={error} testId={`${id}-error`} />
      )}
    </div>
  );
}
