'use client';

import type { ComponentProps } from 'react';
import { Field } from '@/components/ui/field';
import { DateInput } from './DateInput';
import { FieldLabelText } from './FieldLabelText';
import { describedBy, FieldErrorText, FieldHint } from './FieldMessages';

export function FieldDate({
  id,
  label,
  error,
  errorMessage,
  hint,
  optional = false,
  required = false,
  ...input
}: {
  id: string;
  label: string;
  /** Field code, e.g. `validation.required`. */
  error?: string;
  /** Translated text, in place of the one of `error`. */
  errorMessage?: string;
  hint?: string;
  optional?: boolean;
  /** Visible "*" + `aria-required` (pair it with `RequiredLegend` once per form). */
  required?: boolean;
} & Omit<ComponentProps<typeof DateInput>, 'id'>) {
  const code = error ?? (errorMessage ? 'validation.invalid' : undefined);
  return (
    <Field data-invalid={code ? true : undefined}>
      <FieldLabelText htmlFor={id} label={label} required={required} optional={optional} />
      <DateInput
        id={id}
        aria-required={required || undefined}
        aria-invalid={code ? true : undefined}
        aria-describedby={describedBy(id, { error: code, hint })}
        {...input}
      />
      <FieldHint id={id}>{hint}</FieldHint>
      <FieldErrorText
        id={`${id}-error`}
        code={code}
        message={errorMessage}
        testId={`${id}-error`}
      />
    </Field>
  );
}
