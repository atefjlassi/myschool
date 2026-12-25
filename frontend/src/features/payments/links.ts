import type { PaymentFilters, PaymentsTab, ReceiptLanguage } from './types';

/** Paths of the payment screens. Ids only: no name, amount or search text in a URL. */

type Ref = { establishmentId: string; paymentId: string };

export const paymentHref = ({ establishmentId, paymentId }: Ref) =>
  `/payments/${establishmentId}/${paymentId}`;
export const savedHref = (ref: Ref) => `${paymentHref(ref)}/saved`;
export const receiptHref = (ref: Ref, language: ReceiptLanguage) =>
  `${paymentHref(ref)}/receipt?language=${language}`;

export const newPaymentHref = (establishmentId: string, familyId?: string) =>
  `/payments/new?establishment=${establishmentId}${familyId ? `&family=${familyId}` : ''}`;

/** Query of a list or of a day, defaults left out. */
export function paymentsParams(
  establishmentId: string | undefined,
  tab: PaymentsTab,
  filters: Partial<Omit<PaymentFilters, 'page'>> = {},
  day?: string,
): Record<string, string | undefined> {
  return {
    establishment: establishmentId,
    tab: tab === 'payments' ? undefined : tab,
    from: filters.from,
    to: filters.to,
    method: filters.method,
    status: filters.status,
    person: filters.person,
    day,
  };
}
