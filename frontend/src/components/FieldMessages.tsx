'use client';

import { useTranslations } from 'next-intl';
import { FieldDescription, FieldError } from '@/components/ui/field';

/** `aria-describedby` of a control with the hint and error below. */
export const describedBy = (id: string, { error, hint }: { error?: string; hint?: string }) =>
  [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(' ') || undefined;

export function FieldHint({ id, children }: { id: string; children?: string }) {
  if (!children) return null;
  return <FieldDescription id={`${id}-hint`}>{children}</FieldDescription>;
}

/**
 * Translated field error (`errors.fields.*`, e.g. `term.overlap`), or nothing. Not announced on its
 * own: the control refers to it and the form has its own alert.
 */
export function FieldErrorText({
  id,
  code,
  message,
  testId,
}: {
  id?: string;
  code?: string;
  /** Overrides the translated text of `code` (field-specific copy). */
  message?: string;
  testId?: string;
}) {
  const tf = useTranslations('errors.fields');
  if (!code) return null;
  return (
    <FieldError id={id} role={undefined} data-testid={testId}>
      {message || (tf.has(code) ? tf(code as 'validation.invalid') : tf('validation.invalid'))}
    </FieldError>
  );
}
