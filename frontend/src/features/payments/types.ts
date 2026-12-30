import type { components } from '@/lib/api/schema';

type S = components['schemas'];
export type Payment = S['Payment'];
export type PaymentMeans = S['PaymentMeans'];
export type PaymentLine = S['PaymentLine'];
export type PaymentCreditUse = S['PaymentCreditUse'];
export type PaymentHistoryItem = S['PaymentHistoryItem'];
export type PaymentListItem = S['PaymentListItem'];
export type PaymentPage = S['PaymentPage'];
export type PaymentReversal = S['PaymentReversal'];
export type PaymentReversalPage = S['PaymentReversalPage'];
export type PaymentMethod = S['PaymentMethod'];
export type PaymentStatus = S['PaymentStatus'];
export type PaymentMeansStatus = S['PaymentMeansStatus'];
export type RejectionReason = S['ChequeRejectionReason'];
export type RefundMethod = S['RefundMethod'];
export type Refund = S['Refund'];
export type InstallmentLabel = S['InstallmentLabel'];
export type ReceiptWarning = S['ReceiptWarning'];
export type ReceiptRef = S['ReceiptRef'];
export type MoneyPerson = S['MoneyPerson'];
export type FamilyBalance = S['FamilyBalance'];
export type FamilyAccount = S['FamilyAccount'];
export type FamilyAccountPage = S['FamilyAccountPage'];
export type AccountFamily = S['AccountFamily'];
export type AccountStudent = S['AccountStudent'];
export type AccountInstallment = S['AccountInstallment'];
export type SharingProposal = S['SharingProposal'];
export type SharingProposalRequest = S['SharingProposalRequest'];
export type SharingLineInput = S['SharingLineInput'];
export type PaymentRequest = S['PaymentRequest'];
export type PaymentEffect = S['PaymentEffect'];
export type PaymentEffectRequest = S['PaymentEffectRequest'];
export type PossibleDuplicate = S['PossibleDuplicatePayment'];
export type CashDesk = S['CashDesk'];
export type ReceiptLanguage = S['Locale'];

export type PaymentMeansAction = S['PaymentMeansAction'];
export type PaymentGrid = S['PaymentGrid'];
export type GridStudent = S['PaymentGridStudent'];
export type GridCell = S['PaymentGridCell'];
export type GridMonth = S['PaymentGridMonth'];
export type GridPayment = S['PaymentGridPayment'];
export type GridClick = S['PaymentGridClick'];
export type GridTotals = S['PaymentGridTotals'];
export type LateFamily = S['LateFamily'];
export type LateFamilyPage = S['LateFamilyPage'];
export type LateDays = S['LateDays'];
export type ChequeGroup = S['ChequeGroup'];
export type ChequeItem = S['ChequeItem'];
export type ChequePage = S['ChequePage'];
export type MoneyOverview = S['MoneyOverview'];
export type MoneyTotals = S['MoneyTotals'];

export const LATE_DAYS: readonly LateDays[] = ['UP_TO_30', 'FROM_31_TO_60', 'OVER_60'];
export const CHEQUE_GROUPS: readonly ChequeGroup[] = [
  'TO_DEPOSIT',
  'UPCOMING',
  'DEPOSITED',
  'REJECTED',
];

export const METHODS: readonly PaymentMethod[] = ['CASH', 'CHEQUE', 'BILL_OF_EXCHANGE', 'TRANSFER'];
export const REFUND_METHODS: readonly RefundMethod[] = ['CASH', 'CHEQUE', 'TRANSFER'];
export const STATUSES: readonly PaymentStatus[] = [
  'CASHED',
  'TO_CASH',
  'MEANS_REJECTED',
  'MEANS_RETURNED',
  'CANCELLED',
];
export const REJECTION_REASONS: readonly RejectionReason[] = [
  'NOT_ENOUGH_MONEY',
  'ACCOUNT_CLOSED',
  'PAYMENT_STOPPED',
  'FORM_OR_SIGNATURE',
  'OVER_LIMIT',
  'OTHER',
];

export type ActionFailure = {
  ok: false;
  code?: string;
  fieldErrors?: Record<string, string>;
  /** With `payment.possibleDuplicate`. */
  duplicate?: PossibleDuplicate;
};
export type ActionResult = { ok: true } | ActionFailure;
export type RecordResult = { ok: true; paymentId: string; receipt: ReceiptRef } | ActionFailure;

/** Answer of `/bff/grid-months`. */
export type GridMonthAnswer = { box: GridMonth; account: FamilyAccount };
/** Answer of `/bff/late-families`. */
export type LateSearchAnswer = LateFamilyPage & { foundLate: string | null };

/** Answer of `/bff/sharing-proposals`: `code` when the API refused these amounts. */
export type ProposalAnswer = { proposal: SharingProposal | null; code?: string };

/** URL filters of the lists. The search text is personal data: it never goes in the URL. */
export type PaymentFilters = {
  from?: string;
  to?: string;
  method?: PaymentMethod;
  status?: PaymentStatus;
  person?: string;
  page: number;
};
/** `grid`, `late` and `cheques`: F-106. */
export type PaymentsTab = 'grid' | 'late' | 'cheques' | 'payments' | 'reversals' | 'desk';
