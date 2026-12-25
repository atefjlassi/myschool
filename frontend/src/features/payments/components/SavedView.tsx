import { useLocale, useTranslations } from 'next-intl';
import { pageTitleClass } from '@/components/page-title-class';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { WarningCallout } from '@/components/WarningCallout';
import { Amount } from '@/features/fees/components/bits';
import { Link } from '@/i18n/navigation';
import { formatMoney, isZero } from '@/lib/money';
import { cn } from '@/lib/utils';
import { paperOf, receiptNumber } from '../format';
import { newPaymentHref, paymentHref } from '../links';
import type { Payment } from '../types';
import { panel, TaxIdWarning, useFamilyText } from './bits';
import { ReceiptButtons } from './ReceiptButtons';

/** After saving (F-105 screen 3, AC-41, AC-47, AC-51, AC-52): print first, then what the family owes now. */
export function SavedView({
  payment,
  isLead,
  canOpenTaxId,
  readOnly = false,
}: {
  payment: Payment;
  isLead: boolean;
  canOpenTaxId: boolean;
  /** Suspended organization. */
  readOnly?: boolean;
}) {
  const t = useTranslations('payments');
  const locale = useLocale();
  const familyText = useFamilyText();
  const { balance, receipt, family, establishment } = payment;
  const ref = { establishmentId: establishment.id, paymentId: payment.id };
  const outline = buttonVariants({ variant: 'outline', className: 'h-11' });
  return (
    <section
      className={cn(panel, 'mx-auto flex w-full max-w-190 flex-col gap-4 p-5')}
      data-testid="payment-saved"
    >
      <div role="status" className="flex flex-col items-start gap-1">
        <Badge color="success" size="sm">
          {t('savedPage.badge')}
        </Badge>
        <h1 className={pageTitleClass} data-testid="saved-title">
          {t('savedPage.title', { amount: formatMoney(payment.total, locale) })}
        </h1>
        <p className="text-gray-600 dark:text-gray-400" data-testid="saved-receipt">
          {familyText(family)} · {t('receiptNo', { number: receiptNumber(receipt) })}
        </p>
      </div>
      <ReceiptButtons
        receiptRef={{ ...ref, paper: paperOf(payment) }}
        arabicAvailable={receipt.arabicAvailable}
        primary
        focus
        readOnly={readOnly}
      />
      {!receipt.arabicAvailable && (
        <WarningCallout
          testId="arabic-missing"
          action={
            isLead && (
              <Link
                href={`/settings/establishments/${establishment.id}`}
                prefetch={false}
                className={buttonVariants({ variant: 'link', className: 'max-md:min-h-11' })}
              >
                {t('receipt.addName')}
              </Link>
            )
          }
        >
          {t('receipt.arabicShort')}
          {!isLead && ` ${t('askDirector')}`}
        </WarningCallout>
      )}
      {payment.receiptWarnings.includes('TAX_ID_MISSING') && (
        <TaxIdWarning canOpen={canOpenTaxId} />
      )}
      <section className="overflow-hidden rounded-xl border border-gray-200 text-sm dark:border-gray-800">
        <h2 className="border-b border-gray-200 bg-gray-50 px-3.5 py-2 font-semibold text-gray-800 dark:border-gray-800 dark:bg-white/3 dark:text-white/90">
          {t('balance.now')}
        </h2>
        <dl className="px-3.5 py-1">
          {(['paid', 'covered', 'left', 'credit'] as const).map(
            (key) =>
              (key !== 'credit' || !isZero(balance.credit)) && (
                <div
                  key={key}
                  className="flex flex-wrap justify-between gap-x-3 border-b border-gray-100 py-2 last:border-0 dark:border-gray-800"
                >
                  <dt className="text-gray-600 dark:text-gray-400">{t(`balance.${key}`)}</dt>
                  <dd
                    className={cn(
                      'text-gray-800 dark:text-white/90',
                      key === 'left' && 'font-semibold',
                    )}
                    data-testid={`saved-${key}`}
                  >
                    <Amount value={balance[key]} />
                  </dd>
                </div>
              ),
          )}
        </dl>
      </section>
      <div className="flex flex-wrap gap-2.5 max-sm:*:w-full">
        <Link href={paymentHref(ref)} prefetch={false} className={outline} data-testid="saved-view">
          {t('savedPage.view')}
        </Link>
        {!readOnly && (
          <Link href={newPaymentHref(establishment.id)} prefetch={false} className={outline}>
            {t('new')}
          </Link>
        )}
        {family.visible && (
          <Link href={`/families/${family.id}`} prefetch={false} className={outline}>
            {t('savedPage.family')}
          </Link>
        )}
      </div>
    </section>
  );
}
