import type { ChequeFilters, GridPlace, LateFilters } from './tracking/filters';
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
    // "Paiements" opens on the table of the class (F-106).
    tab: tab === 'grid' ? undefined : tab,
    from: filters.from,
    to: filters.to,
    method: filters.method,
    status: filters.status,
    person: filters.person,
    day,
  };
}

type Params = Record<string, string | undefined>;

/** The table of a level or of one class (F-106). */
export const gridParams = (establishmentId: string, place: Partial<GridPlace>): Params => ({
  ...paymentsParams(establishmentId, 'grid'),
  year: place.year,
  level: place.level,
  class: place.schoolClass,
});

export const lateParams = (establishmentId: string, f: Partial<LateFilters>): Params => ({
  ...paymentsParams(establishmentId, 'late'),
  level: f.level,
  class: f.schoolClass,
  late: f.lateDays,
  situation: f.situation,
  sort: f.sort === 'lateSince,asc' ? 'oldest' : undefined,
});

export const chequeParams = (establishmentId: string, f: Partial<ChequeFilters>): Params => ({
  ...paymentsParams(establishmentId, 'cheques'),
  group: f.group === 'TO_DEPOSIT' ? undefined : f.group,
  method: f.method,
  bank: f.bank,
  from: f.from,
  to: f.to,
});
