import { useLocale, useTranslations } from 'next-intl';
import { DataList, DataRow } from '@/components/Facts';
import { pageTitleClass } from '@/components/page-title-class';
import { ResultToast } from '@/components/ResultToast';
import { Section, SectionColumns } from '@/components/Section';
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
import { BackLink, TaxIdWarning, useFamilyText } from './bits';
import { ReceiptButtons } from './ReceiptButtons';
import { SavedTick } from './SavedTick';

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
  const title = t('savedPage.title', { amount: formatMoney(payment.total, locale) });
  const outline = buttonVariants({ variant: 'outline' });
  return (
    <section className="flex flex-col gap-8" data-testid="payment-saved">
      <BackLink
        href={`/payments?${new URLSearchParams({ establishment: establishment.id })}`}
        current={title}
      >
        {t('back')}
      </BackLink>
      {payment.receiptWarnings.includes('TAX_ID_MISSING') ? (
        <ResultToast
          tone="warning"
          text={`${title}. ${t('receipt.taxId')}`}
          action={
            canOpenTaxId && (
              <Link
                href="/settings/organization"
                prefetch={false}
                className={buttonVariants({ variant: 'link', size: 'sm' })}
              >
                {t('receipt.openSetting')}
              </Link>
            )
          }
          testId="saved-toast"
        />
      ) : (
        <ResultToast tone="success" text={title} testId="saved-toast" />
      )}
      <div className="flex flex-col items-start gap-3">
        <SavedTick />
        <Badge variant="success">{t('savedPage.badge')}</Badge>
        <h1 className={pageTitleClass} data-testid="saved-title">
          {title}
        </h1>
        <p
          className="flex flex-wrap gap-x-5 text-base text-muted-foreground"
          data-testid="saved-receipt"
        >
          <span>{familyText(family)}</span>
          <span>{t('receiptNo', { number: receiptNumber(receipt) })}</span>
        </p>
      </div>
      <SectionColumns>
        <div className="flex flex-col gap-4">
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
                    className={buttonVariants({ variant: 'link' })}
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
        </div>
        <Section title={t('balance.now')}>
          <DataList>
            {(['paid', 'covered', 'left', 'credit'] as const).map(
              (key) =>
                (key !== 'credit' || !isZero(balance.credit)) && (
                  <DataRow key={key} label={t(`balance.${key}`)}>
                    <span
                      className={cn(key === 'left' && 'text-lg font-semibold')}
                      data-testid={`saved-${key}`}
                    >
                      <Amount value={balance[key]} />
                    </span>
                  </DataRow>
                ),
            )}
          </DataList>
        </Section>
      </SectionColumns>
      <div className="flex flex-wrap gap-2 border-t pt-6 max-sm:*:w-full">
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
