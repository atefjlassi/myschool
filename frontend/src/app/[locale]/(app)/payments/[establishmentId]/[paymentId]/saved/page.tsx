import { notFound } from 'next/navigation';
import { setRequestLocale } from 'next-intl/server';
import { SavedView } from '@/features/payments/components/SavedView';
import { leads, loadPayment } from '@/features/payments/data';

/** After saving (F-105 screen 3). */
export default async function SavedPaymentPage({
  params,
}: PageProps<'/[locale]/payments/[establishmentId]/[paymentId]/saved'>) {
  const { locale, ...path } = await params;
  setRequestLocale(locale);
  const found = await loadPayment(path);
  if (!found) notFound();
  return (
    <SavedView
      payment={found.payment}
      isLead={leads(found.establishment)}
      canOpenTaxId={found.access.isOwner}
      readOnly={found.access.suspended}
    />
  );
}
