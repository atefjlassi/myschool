import { CheckIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { formatMoney, isZero } from '@/lib/money';

/** The first thing the office looks for: is something late, and how much. */
export function LateFigure({
  late,
  left,
  testId,
}: {
  late: string;
  /** Nothing late: is everything settled, or is the rest for later? */
  left: string;
  testId: string;
}) {
  const t = useTranslations('fees');
  const locale = useLocale();
  if (isZero(late)) {
    return (
      <p
        className="flex items-center gap-2 font-heading text-xl font-medium text-success"
        data-testid={testId}
      >
        <CheckIcon aria-hidden className="size-5 shrink-0" />
        {isZero(left) ? t('strip.settledAll') : t('strip.nothingLate')}
      </p>
    );
  }
  return (
    <p data-testid={testId}>
      <span className="block text-muted-foreground">{t('strip.lateToday')}</span>
      <strong className="block font-heading text-2xl leading-tight font-medium text-destructive tabular-nums sm:text-[1.75rem]">
        {formatMoney(late, locale)}
      </strong>
    </p>
  );
}
