import { notFound } from 'next/navigation';
import { setRequestLocale } from 'next-intl/server';
import {
  cancelPayment,
  cancelRefund,
  clearMeans,
  depositCheques,
  putBackMeans,
  recordRefund,
  rejectMeans,
  returnMeans,
  undoCreditUse,
  undoDeposits,
} from '@/features/payments/actions';
import { PaymentView } from '@/features/payments/components/PaymentView';
import { loadPayment } from '@/features/payments/data';

/** A payment (F-105 screen 4). */
export default async function PaymentPage({
  params,
}: PageProps<'/[locale]/payments/[establishmentId]/[paymentId]'>) {
  const { locale, ...path } = await params;
  setRequestLocale(locale);
  const found = await loadPayment(path);
  if (!found) notFound();
  return (
    <PaymentView
      key={found.payment.id}
      tenantId={found.access.tenantId}
      payment={found.payment}
      readOnly={found.access.suspended}
      actions={{
        cancel: cancelPayment,
        clear: clearMeans,
        reject: rejectMeans,
        return: returnMeans,
        putBack: putBackMeans,
        deposit: depositCheques,
        undoDeposit: undoDeposits,
        undoCredit: undoCreditUse,
        refund: recordRefund,
        cancelRefund,
      }}
    />
  );
}
