import { useTranslations } from 'next-intl';
import type { ComponentProps } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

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
  const t = useTranslations();
  const id = `field-${name}`;
  const describedBy = [error ? `${id}-error` : null, hint ? `${id}-hint` : null]
    .filter(Boolean)
    .join(' ');
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>
        {label}
        {optional && (
          <span className="text-xs font-normal text-muted-foreground">
            ({t('platform.form.optional')})
          </span>
        )}
      </Label>
      <Input
        id={id}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        {...input}
      />
      {hint && (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} data-testid={`${name}-error`} className="text-sm text-destructive">
          {t(`errors.fields.${error}` as 'errors.fields.validation.invalid')}
        </p>
      )}
    </div>
  );
}
