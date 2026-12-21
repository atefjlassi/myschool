import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';

/**
 * Required-field marker of the labels: a visible "*" hidden from assistive tech (the control
 * carries `aria-required="true"`). Explained once per form by `RequiredLegend`.
 */
export function RequiredMark() {
  return (
    <span aria-hidden className="text-red-600 dark:text-red-400" data-slot="required-mark">
      *
    </span>
  );
}

/** One-line "* champ obligatoire" legend at the top of a form with required fields. */
export function RequiredLegend({ className }: { className?: string }) {
  const t = useTranslations('setup');
  return (
    <p
      className={cn('text-sm text-gray-600 dark:text-gray-400', className)}
      data-testid="required-legend"
    >
      {t('common.requiredLegend')}
    </p>
  );
}
