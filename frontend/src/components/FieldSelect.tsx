'use client';

import type { ComponentProps } from 'react';
import { Field } from '@/components/ui/field';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { FieldLabelText } from './FieldLabelText';
import { describedBy, FieldErrorText, FieldHint } from './FieldMessages';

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
} & Omit<ComponentProps<typeof NativeSelect>, 'id' | 'value' | 'onChange'>) {
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabelText htmlFor={id} label={label} required={required} optional={optional} />
      <NativeSelect
        id={id}
        aria-required={required || undefined}
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, { error, hint })}
        {...select}
      >
        {placeholder !== undefined && (
          <NativeSelectOption value="">{placeholder}</NativeSelectOption>
        )}
        {options.map((o) => (
          <NativeSelectOption key={o.value} value={o.value}>
            {o.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <FieldHint id={id}>{hint}</FieldHint>
      <FieldErrorText
        id={`${id}-error`}
        code={error}
        message={errorMessage}
        testId={`${id}-error`}
      />
    </Field>
  );
}
