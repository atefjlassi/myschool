import { notFound } from 'next/navigation';
import { getLocale, setRequestLocale } from 'next-intl/server';
import { ReceiptView } from '@/features/payments/components/ReceiptView';
import { leads, loadPayment } from '@/features/payments/data';
import { paperOf } from '@/features/payments/format';

/**
 * The receipt (F-105 screen 6). This page never asks for the PDF: the first one is the original, so
 * only the click on "Imprimer" may (`receipt-store.ts`).
 */
export default async function ReceiptPage({
  params,
  searchParams,
}: PageProps<'/[locale]/payments/[establishmentId]/[paymentId]/receipt'>) {
  const { locale, ...path } = await params;
  setRequestLocale(locale);
  const [found, sp, uiLocale] = await Promise.all([loadPayment(path), searchParams, getLocale()]);
  if (!found) notFound();
  const { id, establishment, receipt, receiptWarnings } = found.payment;
  const asked = sp.language === 'fr' || sp.language === 'ar' ? sp.language : uiLocale;
  const language = asked === 'ar' ? 'ar' : 'fr';
  return (
    <ReceiptView
      key={language}
      payment={{ id, establishment, receipt, receiptWarnings }}
      paper={paperOf(found.payment)}
      readOnly={found.access.suspended}
      language={language}
      isLead={leads(found.establishment)}
      canOpenTaxId={found.access.isOwner}
    />
  );
}
