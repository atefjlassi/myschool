'use client';

import type { ComponentProps } from 'react';
import {
  Autocomplete,
  AutocompleteContent,
  AutocompleteInput,
  AutocompleteItem,
} from '@/components/ui/autocomplete';
import { Field, FieldLabel } from '@/components/ui/field';
import { ErrorText } from './MoneyField';

/** The banks of the country as suggestions; any other name can be written. */
export function BankField({
  id,
  label,
  value,
  onValueChange,
  banks,
  error,
  ...input
}: {
  id: string;
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  banks: readonly string[];
  /** Translated. */
  error?: string;
} & Omit<ComponentProps<typeof AutocompleteInput>, 'id' | 'value'>) {
  return (
    <Field data-invalid={error ? true : undefined} className="min-w-0">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Autocomplete items={banks} value={value} onValueChange={onValueChange}>
        <AutocompleteInput
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          data-testid={id}
          dir="auto"
          {...input}
        />
        <AutocompleteContent>
          {(bank: string) => (
            <AutocompleteItem key={bank} value={bank}>
              {bank}
            </AutocompleteItem>
          )}
        </AutocompleteContent>
      </Autocomplete>
      <ErrorText id={`${id}-error`}>{error}</ErrorText>
    </Field>
  );
}
