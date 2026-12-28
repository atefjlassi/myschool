'use client';

import { useTranslations } from 'next-intl';
import type { ComponentProps } from 'react';
import { describedBy, FieldErrorText, FieldHint } from '@/components/FieldMessages';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';

/** Labelled input with its translated field error (`errors.fields.*`) and an optional hint. */
export function TextField({
  name,
  label,
  error,
  hint,
  optional = false,
  ...input
}: {
  name: string;
  label: string;
  /** Field code, e.g. `validation.required`. */
  error?: string;
  hint?: string;
  optional?: boolean;
} & Omit<ComponentProps<'input'>, 'name'>) {
  const t = useTranslations('platform.form');
  const id = `field-${name}`;
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id}>
        {label}
        {optional && <span className="font-normal text-muted-foreground">({t('optional')})</span>}
      </FieldLabel>
      <Input
        id={id}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, { error, hint })}
        {...input}
      />
      <FieldHint id={id}>{hint}</FieldHint>
      <FieldErrorText id={`${id}-error`} code={error} testId={`${name}-error`} />
    </Field>
  );
}
