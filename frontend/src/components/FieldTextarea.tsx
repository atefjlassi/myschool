'use client';

import type { ComponentProps } from 'react';
import { Field } from '@/components/ui/field';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { FieldLabelText } from './FieldLabelText';
import { describedBy, FieldErrorText, FieldHint } from './FieldMessages';

/**
 * Controlled labelled textarea, same shape as `FieldText`, plus a live `n/max` counter. Free text uses
 * `dir="auto"` by default.
 */
export function FieldTextarea({
  id,
  label,
  value,
  onValueChange,
  error,
  errorMessage,
  hint,
  optional = false,
  required = false,
  maxLength,
  ...textarea
}: {
  id: string;
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  /** Field code, e.g. `family.addressTooLong`. */
  error?: string;
  /** Overrides the translated text of `error` (field-specific copy). */
  errorMessage?: string;
  hint?: string;
  optional?: boolean;
  /** Visible "*" + `aria-required` (pair it with `RequiredLegend` once per form). */
  required?: boolean;
  maxLength?: number;
} & Omit<ComponentProps<'textarea'>, 'id' | 'value' | 'onChange' | 'maxLength'>) {
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabelText htmlFor={id} label={label} required={required} optional={optional} />
      <Textarea
        id={id}
        aria-required={required || undefined}
        dir="auto"
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, { error, hint })}
        {...textarea}
      />
      <div className="flex items-start justify-between gap-3">
        <FieldHint id={id}>{hint}</FieldHint>
        {maxLength !== undefined && (
          <bdi
            dir="ltr"
            data-testid={`${id}-counter`}
            className={cn(
              'ms-auto shrink-0 text-xs tabular-nums',
              value.length > maxLength ? 'text-destructive' : 'text-muted-foreground',
            )}
          >
            {value.length}/{maxLength}
          </bdi>
        )}
      </div>
      <FieldErrorText
        id={`${id}-error`}
        code={error}
        message={errorMessage}
        testId={`${id}-error`}
      />
    </Field>
  );
}
