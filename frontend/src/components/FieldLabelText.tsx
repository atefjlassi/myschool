'use client';

import { useTranslations } from 'next-intl';
import { FieldLabel } from '@/components/ui/field';
import { RequiredMark } from './RequiredLegend';

/** Label of a form control, with "*" or "(facultatif)". */
export function FieldLabelText({
  htmlFor,
  label,
  required = false,
  optional = false,
}: {
  htmlFor: string;
  label: string;
  required?: boolean;
  optional?: boolean;
}) {
  const t = useTranslations('setup');
  return (
    <FieldLabel htmlFor={htmlFor}>
      {label}
      {required && <RequiredMark />}
      {optional && (
        <span className="font-normal text-muted-foreground">({t('common.optional')})</span>
      )}
    </FieldLabel>
  );
}
