'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { PageTitle } from '@/components/PageTitle';
import { Button, buttonVariants } from '@/components/ui/button';
import { useHydrated } from '@/components/use-hydrated';
import { ActionErrorMessage } from '@/features/platform/ActionErrorMessage';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { receiptNumber } from '../format';
import { paymentHref } from '../links';
import { pdfPages } from '../pdf-pages';
import { openReceipt, useReceipt } from '../receipt-store';
import type { Payment, ReceiptLanguage } from '../types';
import { BackLink, Centered, panel, SUSPENDED_ID, SuspendedReason, TaxIdWarning } from './bits';
import { useOpenReceipt } from './ReceiptButtons';

/**
 * The paper of a payment (F-105 screen 6, AC-42 to AC-52): the PDF of the server, drawn on the page
 * so that it also shows on a phone. Opened by a click only (`receipt-store.ts`). "Imprimer" prints
 * the pages already here: nothing is asked again.
 */
export function ReceiptView({
  payment,
  paper,
  language,
  isLead,
  canOpenTaxId,
  readOnly = false,
  render = pdfPages,
}: {
  payment: Pick<Payment, 'id' | 'establishment' | 'receipt' | 'receiptWarnings'>;
  /** `paperOf` the payment. */
  paper?: string;
  language: ReceiptLanguage;
  /** OWNER or DIRECTOR: may add the Arabic name. */
  isLead: boolean;
  canOpenTaxId: boolean;
  /** Suspended organization: a paper already here still prints, nothing new is asked. */
  readOnly?: boolean;
  render?: typeof pdfPages;
}) {
  const t = useTranslations('payments');
  const locale = useLocale();
  const hydrated = useHydrated();
  const { receipt } = payment;
  const ref = { establishmentId: payment.establishment.id, paymentId: payment.id, paper };
  const print = useReceipt({ ...ref, language });
  const described = readOnly ? SUSPENDED_ID : undefined;
  const open = useOpenReceipt(ref, receipt.arabicAvailable);
  const [whole, setWhole] = useState(true);
  const [pages, setPages] = useState<{ of: Blob; urls: string[] | null } | null>(null);

  const [draws, setDraws] = useState(0);

  const pdf = print?.pdf ?? null;
  useEffect(() => {
    if (!pdf) return;
    let live = true;
    let made: string[] = [];
    render(pdf).then(
      (urls) => {
        made = urls;
        if (live) setPages({ of: pdf, urls });
        else urls.forEach((url) => URL.revokeObjectURL(url));
      },
      () => {
        if (live) setPages({ of: pdf, urls: null });
      },
    );
    return () => {
      live = false;
      made.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [pdf, render, draws]);

  const noArabic =
    language === 'ar' && (!receipt.arabicAvailable || print?.code === 'receipt.arabicNameMissing');
  const drawn = pages && pages.of === pdf ? pages : null;
  const urls = drawn?.urls ?? null;
  const failed = print?.status === 'failed' || (!!drawn && !urls);
  const other = language === 'fr' ? 'ar' : 'fr';
  const number = receiptNumber(receipt);

  return (
    <div className="flex flex-col gap-4" data-testid="receipt-page">
      <BackLink href={paymentHref(ref)}>{t('receipt.back')}</BackLink>
      <div className="flex flex-wrap items-center justify-between gap-3 page-banner">
        <div>
          <PageTitle testId="receipt-title">{t('receipt.title', { number })}</PageTitle>
          <p role="status" className="text-sm text-gray-600 dark:text-gray-400">
            {!noArabic && urls && print?.copy && (
              <span data-testid="receipt-copy" data-copy={print.copy}>
                {t(`receipt.${print.copy}`)}
              </span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Button
            variant="outline"
            className="h-11"
            disabled={!hydrated || readOnly}
            aria-describedby={described}
            onClick={() => open(other)}
            data-testid={`receipt-${other}`}
          >
            {t(`receipt.other.${other}`)}
          </Button>
          {!noArabic && urls && (
            <>
              <Button
                variant="outline"
                className="h-11 md:hidden"
                aria-pressed={!whole}
                onClick={() => setWhole((w) => !w)}
                data-testid="receipt-zoom"
              >
                {whole ? t('receipt.enlarge') : t('receipt.wholePage')}
              </Button>
              <Button className="h-11" onClick={() => window.print()} data-testid="receipt-print">
                {t('receipt.printNow')}
              </Button>
            </>
          )}
        </div>
      </div>

      {readOnly && <SuspendedReason />}
      {noArabic ? (
        <section className={panel}>
          <Centered title={t('receipt.arabicTitle')} testId="receipt-no-arabic">
            <p className="text-gray-600 dark:text-gray-400">{t('receipt.arabic')}</p>
            {isLead ? (
              <Link
                href={`/settings/establishments/${payment.establishment.id}`}
                prefetch={false}
                className={buttonVariants({ className: 'h-11' })}
              >
                {t('receipt.addName')}
              </Link>
            ) : (
              <p>{t('receipt.askName')}</p>
            )}
          </Centered>
        </section>
      ) : (
        <>
          {payment.receiptWarnings.includes('TAX_ID_MISSING') && (
            <TaxIdWarning canOpen={canOpenTaxId} />
          )}
          {failed ? (
            <section className={panel}>
              <Centered title={t('receipt.failedTitle')} testId="receipt-failed">
                <ActionErrorMessage code={print?.code ?? 'unknown'} testId="receipt-error" />
                <p className="text-gray-600 dark:text-gray-400">{t('receipt.again')}</p>
                {/* The PDF is here but could not be drawn: asking again would make a duplicate. */}
                <Button
                  className="h-11"
                  disabled={readOnly && !pdf}
                  aria-describedby={described}
                  onClick={() => {
                    if (!pdf) return void openReceipt({ ...ref, language });
                    setPages(null);
                    setDraws((n) => n + 1);
                  }}
                  data-testid="receipt-retry"
                >
                  {t('retry')}
                </Button>
              </Centered>
            </section>
          ) : !print ? (
            <section className={panel}>
              <Centered title={t('receipt.closedTitle')} testId="receipt-closed">
                <p className="max-w-prose text-gray-600 dark:text-gray-400">
                  {t('receipt.closed')}
                </p>
                <Button
                  className="h-11"
                  disabled={!hydrated || readOnly}
                  aria-describedby={described}
                  onClick={() => void openReceipt({ ...ref, language })}
                  data-testid="receipt-open"
                >
                  {t(`receipt.print.${language}`)}
                </Button>
              </Centered>
            </section>
          ) : !urls ? (
            <p role="status" className="p-8 text-center" data-testid="receipt-loading">
              {t('receipt.loading')}
            </p>
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-label={t('receipt.preview')}
              data-testid="receipt-paper"
              className="overflow-auto pb-2.5 outline-none focus-visible:shadow-focus-ring"
            >
              {urls.map((url, i) => (
                // eslint-disable-next-line @next/next/no-img-element -- a picture made in the browser
                <img
                  key={url}
                  src={url}
                  alt={t('receipt.page', { number, page: i + 1 })}
                  className={cn(
                    'mx-auto mb-4 block bg-white shadow-theme-md',
                    whole ? 'w-full max-w-[794px]' : 'w-[794px] max-w-none',
                  )}
                />
              ))}
            </div>
          )}
        </>
      )}
      {urls && !noArabic && <PaperToPrint urls={urls} lang={locale} />}
    </div>
  );
}

/** Beside the app in the page: the only thing on the paper (`globals.css`, `@media print`). */
function PaperToPrint({ urls, lang }: { urls: string[]; lang: string }) {
  return createPortal(
    <div data-receipt-print aria-hidden lang={lang} className="hidden print:block">
      <style>{'@page { size: A4; margin: 0 }'}</style>
      {urls.map((url) => (
        // eslint-disable-next-line @next/next/no-img-element -- a picture made in the browser
        <img key={url} src={url} alt="" className="block h-[296.5mm] w-[210mm] break-after-page" />
      ))}
    </div>,
    document.body,
  );
}
