import { useLocale, useTranslations } from 'next-intl';
import { SectionCard } from '@/components/SectionCard';
import { StripLegend, YearStrip } from '@/features/fees/components/YearStrip';
import { lateAfter, openStrips } from '@/features/fees/year-strip';
import { formatMoney, isZero } from '@/lib/money';
import { cn } from '@/lib/utils';
import { severalYears } from '../format';
import type { AccountInstallment, AccountStudent } from '../types';
import { useFirstNames } from './bits';

/**
 * The months the family still has to pay, by child. They fill in with what the payment being typed pays, so
 * that the office can show it to the parent before saving.
 */
export function PaymentYear({
  installments,
  students,
  applied,
  today,
  className,
}: {
  installments: readonly AccountInstallment[];
  students: readonly AccountStudent[];
  /** Installment id → amount, from the sharing on the screen. */
  applied: ReadonlyMap<string, string>;
  today: string;
  className?: string;
}) {
  const t = useTranslations('payments');
  const locale = useLocale();
  const nameOf = useFirstNames(students);
  const strips = openStrips(installments, today, applied);
  if (strips.size === 0) return null;
  // Only the months with something left: an older year may still have one.
  const months = [...new Set([...strips.values()].flat().map((m) => m.month))].sort();
  const late = lateAfter(installments, today);
  const after = lateAfter(installments, today, applied);
  return (
    <SectionCard testId="payment-year" className={className}>
      <h2 className="sr-only">{t('form.months')}</h2>
      <ul className="flex flex-col gap-3">
        {students
          .filter((s) => strips.has(s.id))
          .map((s) => (
            <li
              key={s.id}
              className="grid items-center gap-x-4 gap-y-1.5 sm:grid-cols-[6.5rem_minmax(0,1fr)]"
            >
              <span className="truncate font-medium">{nameOf(s.id)}</span>
              <YearStrip
                months={months}
                strip={strips.get(s.id)!}
                today={today}
                name={nameOf(s.id)}
                withYear={severalYears(installments)}
                settling
              />
            </li>
          ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <StripLegend strips={[...strips.values()]} settling />
        {!isZero(late) && (
          <p data-testid="payment-late">
            <span className="text-muted-foreground">
              {after === late ? t('form.late') : t('form.lateAfter')}
            </span>{' '}
            <strong
              className={cn('font-medium', isZero(after) ? 'text-success' : 'text-destructive')}
            >
              {formatMoney(after, locale)}
            </strong>
          </p>
        )}
      </div>
    </SectionCard>
  );
}
