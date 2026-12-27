'use client';

import { useTranslations } from 'next-intl';
import type { ComponentProps } from 'react';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { FieldErrorText } from './FieldText';
import { RequiredMark } from './RequiredLegend';

/**
 * Controlled labelled textarea, same shape as `FieldText` (label, "(facultatif)", hint, translated
 * field error), plus a live `n/max` counter. Free text uses `dir="auto"` by default.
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
  className,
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
      <textarea
        id={id}
        aria-required={required || undefined}
        dir="auto"
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className={cn(
          'min-h-24 w-full rounded-[10px] border border-gray-300 bg-white px-4 py-2.5 text-base text-gray-800 shadow-theme-xs outline-hidden focus:border-brand-300 focus:ring-3 focus:ring-brand-500/20 aria-invalid:border-red-500 aria-invalid:ring-3 aria-invalid:ring-red-500/20 md:text-sm dark:border-gray-700 dark:bg-gray-900 dark:text-white/90',
          className,
        )}
        {...textarea}
      />
      <div className="flex items-start justify-between gap-3">
        {hint ? (
          <p id={`${id}-hint`} className="text-xs text-gray-600 dark:text-gray-400">
            {hint}
          </p>
        ) : (
          <span />
        )}
        {maxLength !== undefined && (
          <span
            data-testid={`${id}-counter`}
            className={cn(
              'shrink-0 text-xs tabular-nums',
              value.length > maxLength ? 'text-red-700' : 'text-gray-600',
            )}
          >
            <bdi dir="ltr">
              {value.length}/{maxLength}
            </bdi>
          </span>
        )}
      </div>
      {errorMessage && error ? (
        <p id={`${id}-error`} data-testid={`${id}-error`} className="text-sm text-red-700">
          {errorMessage}
        </p>
      ) : (
        <FieldErrorText id={`${id}-error`} code={error} testId={`${id}-error`} />
      )}
    </div>
  );
}
