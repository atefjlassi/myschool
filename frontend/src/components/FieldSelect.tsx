'use client';

import type { ComponentProps } from 'react';
import { Field } from '@/components/ui/field';
import { FieldLabelText } from './FieldLabelText';
import { describedBy, FieldErrorText, FieldHint } from './FieldMessages';
import { SelectInput } from './SelectInput';

/** Labelled list of choices, same shape as `FieldText`. */
export function FieldSelect({
  id,
  label,
  error,
  errorMessage,
  hint,
  optional = false,
  required = false,
  ...select
}: {
  id: string;
  label: string;
  error?: string;
  errorMessage?: string;
  hint?: string;
  optional?: boolean;
  /** Visible "*" + `aria-required` (pair it with `RequiredLegend` once per form). */
  required?: boolean;
} & Omit<ComponentProps<typeof SelectInput>, 'id'>) {
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabelText htmlFor={id} label={label} required={required} optional={optional} />
      <SelectInput
        id={id}
        className="w-full"
        aria-required={required || undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, { error, hint })}
        {...select}
      />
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
