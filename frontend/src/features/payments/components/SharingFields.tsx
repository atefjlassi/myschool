'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Input } from '@/components/ui/input';
import { monthName } from '@/features/fees/plan';
import { monthOf } from '@/features/fees/student';
import type { FormErrors } from '../form';
import { amountText, severalYears } from '../format';
import type { AccountInstallment, AccountStudent } from '../types';
import { useFirstNames } from './bits';
import { ErrorText, useErrorText } from './MoneyField';

/** "Modifier" the sharing: one field per installment, for a payment and for a use of credit (AC-7). */
export function SharingFields({
  installments,
  students,
  typed,
  errors,
  onChange,
}: {
  installments: readonly AccountInstallment[];
  students: readonly AccountStudent[];
  /** As typed, by installment. */
  typed: Readonly<Record<string, string>>;
  errors: FormErrors;
  onChange: (installmentId: string, value: string) => void;
}) {
  const t = useTranslations('payments');
  const locale = useLocale();
  const nameOf = useFirstNames(students);
  const errorText = useErrorText();
  const withYear = severalYears(installments);
  return (
    <div className="flex flex-col gap-1.5">
      <ul className="max-h-82 overflow-y-auto pe-1" data-testid="sharing-fields">
        {installments.map((i) => {
          const id = `share-${i.id}`;
          const error = errors[`share.${i.id}`];
          return (
            <li
              key={i.id}
              className="flex items-center justify-between gap-3 border-b border-gray-100 py-1.5 last:border-0 dark:border-gray-800"
            >
              <label htmlFor={id} className="min-w-0 text-sm text-gray-800 dark:text-white/90">
                <span className="block first-letter:uppercase">
                  {t('sharing.row', {
                    month: monthName(monthOf(i), locale, withYear),
                    student: nameOf(i.studentId),
                  })}
                </span>
                <span className="block meta-line">
                  {t('sharing.leftOf', {
                    fee: locale === 'ar' && i.feeNameAr ? i.feeNameAr : i.feeNameFr,
                    amount: amountText(i.left),
                  })}
                </span>
                <ErrorText id={`${id}-error`}>{error && errorText(error)}</ErrorText>
              </label>
              {/* The margin keeps the focus ring inside the scrolling list. */}
              <Input
                id={id}
                dir="ltr"
                inputMode="decimal"
                autoComplete="off"
                value={typed[i.id] ?? ''}
                onChange={(e) => onChange(i.id, e.target.value)}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${id}-error` : undefined}
                className="m-1 w-31 shrink-0"
                data-testid="share-input"
              />
            </li>
          );
        })}
      </ul>
      <ErrorText id="sharing-error">{errors.sharing && errorText(errors.sharing)}</ErrorText>
    </div>
  );
}
