import { addMonths } from '@/features/fees/student';
import { isPlainDate } from '@/lib/dates';
import { compareAmounts, isZero, parseAmount, sumAmounts } from '@/lib/money';
import type {
  AccountInstallment,
  PaymentMethod,
  PaymentRequest,
  SharingLineInput,
  SharingProposalRequest,
} from './types';

/** Pure model of "Nouveau paiement" (F-105 screen 2). Amounts stay text: no float, ever. */

export const MAX_MEANS = 20;
/** Suggestions only: the bank is a free field. */
export const BANKS = [
  'BIAT',
  'STB',
  'BNA',
  'BH Bank',
  'Amen Bank',
  'Attijari bank',
  'UIB',
  'La Poste',
];

/** An API amount in a field: `"212.500"` → "212,500". */
export const amountField = (value: string) => value.replace('.', ',');

export type MeansRow = {
  /** Stable while the row is on the screen. */
  key: number;
  method: PaymentMethod;
  /** As typed. */
  amount: string;
  bank: string;
  number: string;
  date: string;
  holder: string;
  /** The optional fields are open. */
  more: boolean;
};

export const emptyRow = (key: number, method: PaymentMethod): MeansRow => ({
  key,
  method,
  amount: '',
  bank: '',
  number: '',
  date: '',
  holder: '',
  more: false,
});

/** `payments.error.*` by field: `m<key>.amount`, `share.<installment>`, `sharing`, `paymentDate`… */
export type FormErrors = Record<string, string>;

/** The same day of the next month, or its last day: `2027-01-31` → `2027-02-28`. */
export function nextMonthDay(date: string): string {
  if (!isPlainDate(date)) return '';
  const month = addMonths(date.slice(0, 7), 1);
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${String(Math.min(last, Number(date.slice(8)))).padStart(2, '0')}`;
}

/** Adds a means: another cheque keeps the bank and takes the next month. */
export function addRow(
  rows: readonly MeansRow[],
  method: PaymentMethod,
  key: number,
  today: string,
): MeansRow[] {
  const last = rows.findLast((r) => r.method === method);
  const row: MeansRow = {
    ...emptyRow(key, method),
    bank: last?.bank ?? '',
    date: method === 'TRANSFER' ? last?.date || today : last ? nextMonthDay(last.date) : '',
  };
  if (method === 'CASH') return [{ ...row, date: '' }, ...rows];
  // The empty cash field of the start: the family gives something else.
  const kept = rows.length === 1 && rows[0].method === 'CASH' && !rows[0].amount.trim() ? [] : rows;
  return [...kept, row];
}

export const isPaper = (method: PaymentMethod) =>
  method === 'CHEQUE' || method === 'BILL_OF_EXCHANGE';

const typedAmount = (text: string) => {
  const amount = parseAmount(text);
  return amount && !isZero(amount) ? amount : null;
};

/** The rows with an amount: an empty cash field beside other means is left out. */
export const countedRows = (rows: readonly MeansRow[]) =>
  rows.filter((r) => typedAmount(r.amount) !== null);

export const totalOf = (rows: readonly MeansRow[]) =>
  sumAmounts(countedRows(rows).map((r) => typedAmount(r.amount)!));

/** What the server needs to share the money; `null` while no amount is typed. */
export function proposalRequest(
  rows: readonly MeansRow[],
  sharing: readonly SharingLineInput[] | null,
): SharingProposalRequest | null {
  const means = countedRows(rows).map((r) => ({
    method: r.method,
    amount: typedAmount(r.amount)!,
    ...(isPaper(r.method) && isPlainDate(r.date) ? { date: r.date } : {}),
  }));
  if (means.length === 0) return null;
  return {
    means,
    ...(sharing && {
      sharing: sharing.map(({ installmentId, amount }) => ({ installmentId, amount })),
    }),
  };
}

/** Lines typed by hand, those with an amount, in the order of the installments. */
export const typedSharing = (
  typed: Readonly<Record<string, string>>,
  installments: readonly AccountInstallment[],
): SharingLineInput[] =>
  installments.flatMap((i) => {
    const amount = typedAmount(typed[i.id] ?? '');
    return amount ? [{ installmentId: i.id, amount, left: i.left }] : [];
  });

/** Errors of the lines typed by hand; `total` = the money there is to share. */
export function sharingErrors(
  typed: Readonly<Record<string, string>>,
  installments: readonly AccountInstallment[],
  total: string,
): FormErrors {
  const errors: FormErrors = {};
  for (const i of installments) {
    const text = typed[i.id] ?? '';
    if (!text.trim()) continue;
    const amount = parseAmount(text);
    if (!amount) errors[`share.${i.id}`] = 'amount';
    else if (compareAmounts(amount, i.left) > 0) errors[`share.${i.id}`] = 'over';
  }
  const shared = sumAmounts(typedSharing(typed, installments).map((l) => l.amount));
  if (compareAmounts(shared, total) > 0) errors.sharing = 'sum';
  return errors;
}

export function amountError(text: string): string | null {
  const amount = parseAmount(text);
  return !amount ? 'amount' : isZero(amount) ? 'zero' : null;
}

export function validate(
  form: { rows: readonly MeansRow[]; date: string; typed: Record<string, string> | null },
  account: { installments: readonly AccountInstallment[]; earliestPaymentDate: string },
  today: string,
): FormErrors {
  const errors: FormErrors = {};
  for (const r of form.rows) {
    if (r.method === 'CASH' && !r.amount.trim() && form.rows.length > 1) continue;
    const at = (field: string) => `m${r.key}.${field}`;
    const wrong = amountError(r.amount);
    if (wrong) errors[at('amount')] = wrong;
    if (r.method === 'CHEQUE' && !r.bank.trim()) errors[at('bank')] = 'bank';
    if (r.method === 'CHEQUE' && !r.number.trim()) errors[at('number')] = 'number';
    if (r.method === 'TRANSFER' && !r.number.trim()) errors[at('number')] = 'reference';
    if (r.method !== 'CASH' && !isPlainDate(r.date)) errors[at('date')] = 'date';
  }
  if (!isPlainDate(form.date)) errors.paymentDate = 'date';
  else if (form.date > today) errors.paymentDate = 'future';
  else if (form.date < account.earliestPaymentDate) errors.paymentDate = 'old';
  if (form.typed) {
    Object.assign(errors, sharingErrors(form.typed, account.installments, totalOf(form.rows)));
  }
  return errors;
}

export const meansInput = (rows: readonly MeansRow[]): PaymentRequest['means'] =>
  countedRows(rows).map((r) => {
    const text = (value: string) => (r.method === 'CASH' ? null : value.trim() || null);
    const paper = (value: string) => (isPaper(r.method) ? text(value) : null);
    return {
      method: r.method,
      amount: typedAmount(r.amount)!,
      bank: paper(r.bank),
      number: text(r.number),
      date: text(r.date),
      holderName: paper(r.holder),
    };
  });

const MEANS_FIELD: Record<string, string> = {
  amount: 'amount',
  bank: 'bank',
  number: 'number',
  date: 'date',
  holderName: 'holder',
};

/**
 * Field errors of the API (`means[1].bank`, `sharing[0]`) on the rows and lines that were sent.
 * What has no place in the form is under `form`.
 */
export function placeErrors(
  fieldErrors: Record<string, string>,
  rows: readonly MeansRow[],
  sharing: readonly SharingLineInput[],
): FormErrors {
  const sent = countedRows(rows);
  const errors: FormErrors = {};
  for (const [path, code] of Object.entries(fieldErrors)) {
    const means = /^means\[(\d+)\]\.(\w+)$/.exec(path);
    const line = /^sharing\[(\d+)\]/.exec(path);
    const row = means && sent[Number(means[1])];
    const field = means && MEANS_FIELD[means[2]];
    const shared = line && sharing[Number(line[1])];
    if (row && field) {
      const missing = code === 'validation.required' && field !== 'holder';
      const reference = field === 'number' && row.method === 'TRANSFER';
      errors[`m${row.key}.${field}`] = !missing ? 'invalid' : reference ? 'reference' : field;
    } else if (shared) {
      errors[`share.${shared.installmentId}`] =
        code === 'payment.exceedsInstallment' ? 'over' : 'invalid';
    } else if (path === 'sharing') errors.sharing = 'sum';
    else if (path === 'paymentDate') {
      errors.paymentDate = code === 'payment.dateNotAllowed' ? 'old' : 'invalid';
    } else if (path === 'payerGuardianId') errors.payer = 'invalid';
    else errors.form = 'invalid';
  }
  return errors;
}
