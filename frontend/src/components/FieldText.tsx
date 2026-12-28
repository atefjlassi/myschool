'use client';

import type { ComponentProps } from 'react';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { FieldLabelText } from './FieldLabelText';
import { describedBy, FieldErrorText, FieldHint } from './FieldMessages';

export { FieldErrorText };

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
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabelText htmlFor={id} label={label} required={required} optional={optional} />
      <Input
        id={id}
        aria-required={required || undefined}
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, { error, hint })}
        {...input}
      />
      <FieldHint id={id}>{hint}</FieldHint>
      <FieldErrorText id={`${id}-error`} code={error} testId={`${id}-error`} />
    </Field>
  );
}
