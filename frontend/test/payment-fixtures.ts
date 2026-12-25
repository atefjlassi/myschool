// F-105 fixtures: the family of the spec example, on 23/12/2026, cheque A rejected.
import type {
  AccountInstallment,
  CashDesk,
  FamilyAccount,
  FamilyBalance,
  Payment,
  PaymentMeans,
  SharingProposal,
} from '@/features/payments/types';

export const E1 = '0193b1c2-7a00-7000-8000-000000000501';
export const FAMILY = '0193b1c2-7a00-7000-8000-000000000a01';
export const FATHER = '0193b1c2-7a00-7000-8000-000000000b01';
export const MOTHER = '0193b1c2-7a00-7000-8000-000000000b02';
export const MERIEM = '0193b1c2-7a00-7000-8000-000000000c01';
export const YASSINE = '0193b1c2-7a00-7000-8000-000000000c02';
export const PAYMENT = '0193b1c2-7a00-7000-8000-000000000f01';
export const YEAR = '0193b1c2-7a00-7000-8000-000000000601';
const uuid = (n: number) => `0193b1c2-7a00-7000-8000-0000000d${String(n).padStart(4, '0')}`;

export const SECRETARY = { userId: uuid(901), displayName: 'Hela Zouari' };
export const DIRECTOR = { userId: uuid(902), displayName: 'Karim Mansour' };
const ESTABLISHMENT = { id: E1, nameFr: 'Collège', nameAr: 'المدرسة' };

const students = [
  {
    id: MERIEM,
    matricule: '00131',
    visible: true,
    firstNameFr: 'Meriem',
    lastNameFr: 'Ben Salah',
    firstNameAr: 'مريم',
    lastNameAr: 'بن صالح',
  },
  {
    id: YASSINE,
    matricule: '00132',
    visible: true,
    firstNameFr: 'Yassine',
    lastNameFr: 'Ben Salah',
    firstNameAr: 'ياسين',
    lastNameAr: 'بن صالح',
  },
];
const family = {
  id: FAMILY,
  visible: true,
  lastNameFr: 'Ben Salah',
  lastNameAr: 'بن صالح',
  students,
};

export const installment = (
  n: number,
  month: string,
  studentId: string,
  amount: string,
  over: Partial<AccountInstallment> = {},
): AccountInstallment => ({
  id: uuid(n),
  studentId,
  academicYearId: YEAR,
  academicYearLabel: '2026-2027',
  feeNameFr: 'Scolarité',
  feeNameAr: 'معلوم الدراسة',
  kind: 'TUITION',
  periodKey: month,
  dueDate: `${month}-05`,
  amount,
  paid: '0.000',
  covered: '0.000',
  left: amount,
  label: 'LATE',
  ...over,
});

export const OCTOBER_M = installment(1, '2026-10', MERIEM, '280.000', {
  paid: '68.000',
  left: '212.000',
});
export const OCTOBER_Y = installment(2, '2026-10', YASSINE, '252.000');
export const CANTEEN_Y = installment(3, '2026-10', YASSINE, '90.000', {
  feeNameFr: 'Cantine',
  feeNameAr: 'المطعم المدرسي',
  kind: 'SERVICE',
});
export const NOVEMBER_M = installment(4, '2026-11', MERIEM, '280.000', {
  covered: '212.000',
  left: '68.000',
});

export const BALANCE: FamilyBalance = {
  paid: '900.000',
  covered: '700.000',
  left: '622.000',
  credit: '0.000',
  refundableCredit: '0.000',
};

export const account = (over: Partial<FamilyAccount> = {}): FamilyAccount => ({
  family,
  establishment: ESTABLISHMENT,
  guardians: [
    {
      id: FATHER,
      relationship: 'FATHER',
      primary: true,
      firstNameFr: 'Sami',
      lastNameFr: 'Ben Salah',
      firstNameAr: 'سامي',
      lastNameAr: 'بن صالح',
    },
    {
      id: MOTHER,
      relationship: 'MOTHER',
      primary: false,
      firstNameFr: 'Leila',
      lastNameFr: 'Ben Salah',
      firstNameAr: 'ليلى',
      lastNameAr: 'بن صالح',
    },
  ],
  former: false,
  balance: BALANCE,
  dueToday: '622.000',
  installments: [OCTOBER_M, OCTOBER_Y, CANTEEN_Y, NOVEMBER_M],
  inactivePlanYears: [],
  earliestPaymentDate: '2026-12-16',
  receiptWarnings: [],
  allowedActions: ['RECORD_PAYMENT'],
  ...over,
});

const line = (i: AccountInstallment, amount: string) => ({ installment: i, amount });
const part = (i: AccountInstallment, amount: string) => ({ installmentId: i.id, amount });

/** 300 in cash and a cheque of 322: AC-9. */
export const PROPOSAL: SharingProposal = {
  total: '622.000',
  shared: '622.000',
  credit: '0.000',
  lines: [
    line(OCTOBER_M, '212.000'),
    line(OCTOBER_Y, '252.000'),
    line(CANTEEN_Y, '90.000'),
    line(NOVEMBER_M, '68.000'),
  ],
  means: [
    { lines: [part(OCTOBER_M, '212.000'), part(OCTOBER_Y, '88.000')], credit: '0.000' },
    {
      lines: [part(OCTOBER_Y, '164.000'), part(CANTEEN_Y, '90.000'), part(NOVEMBER_M, '68.000')],
      credit: '0.000',
    },
  ],
  balanceBefore: BALANCE,
  balanceAfter: { ...BALANCE, paid: '1200.000', covered: '1022.000', left: '0.000' },
};

export const means = (over: Partial<PaymentMeans> = {}): PaymentMeans => ({
  id: uuid(101),
  method: 'CHEQUE',
  amount: '622.000',
  bank: 'BIAT',
  number: '1204581',
  date: '2026-10-05',
  holderName: null,
  status: 'RECEIVED',
  statusDate: null,
  rejectionReason: null,
  returnReason: null,
  lines: [
    {
      installmentId: OCTOBER_M.id,
      student: students[0],
      feeNameFr: 'Scolarité',
      feeNameAr: 'معلوم الدراسة',
      periodKey: '2026-10',
      dueDate: '2026-10-05',
      installmentAmount: '280.000',
      amount: '212.000',
      live: true,
    },
  ],
  creditUses: [],
  credit: '0.000',
  allowedActions: ['CLEAR', 'REJECT', 'RETURN'],
  ...over,
});

export const payment = (over: Partial<Payment> = {}): Payment => ({
  id: PAYMENT,
  version: 4,
  establishment: ESTABLISHMENT,
  family,
  payer: {
    firstNameFr: 'Sami',
    lastNameFr: 'Ben Salah',
    firstNameAr: 'سامي',
    lastNameAr: 'بن صالح',
  },
  paymentDate: '2026-09-20',
  recordedAt: '2026-09-20T09:30:00Z',
  recordedBy: SECRETARY,
  total: '1522.000',
  credit: '0.000',
  status: 'TO_CASH',
  means: [
    means({
      id: uuid(100),
      method: 'CASH',
      amount: '900.000',
      bank: null,
      number: null,
      date: null,
      status: null,
      lines: [],
      allowedActions: [],
    }),
    means(),
  ],
  refunds: [],
  cancellation: null,
  receipt: { academicYearLabel: '2026-2027', number: 42, opened: false, arabicAvailable: true },
  receiptWarnings: [],
  balance: BALANCE,
  history: [{ type: 'RECORDED', at: '2026-09-20T09:30:00Z', by: SECRETARY }],
  allowedActions: ['CANCEL'],
  ...over,
});

export const desk = (over: Partial<CashDesk> = {}): CashDesk => ({
  day: '2026-12-23',
  ownOnly: false,
  cash: { received: '1490.000', refunded: '200.000', cancelled: '800.000', net: '490.000' },
  people: [
    {
      person: SECRETARY,
      amounts: [{ method: 'CASH', amount: '1490.000' }],
      total: '1490.000',
    },
  ],
  totals: [{ method: 'CASH', amount: '1490.000' }],
  total: '1490.000',
  payments: [
    {
      id: PAYMENT,
      recordedAt: '2026-12-23T07:40:00Z',
      paymentDate: '2026-12-22',
      receipt: { academicYearLabel: '2026-2027', number: 51 },
      family,
      recordedBy: SECRETARY,
      total: '670.000',
      cancelledAt: null,
    },
  ],
  movements: [
    {
      type: 'PAYMENT_CANCELLED',
      at: '2026-12-23T08:20:00Z',
      by: DIRECTOR,
      paymentId: PAYMENT,
      family,
      paymentRecordedAt: '2026-12-21T09:20:00Z',
      method: null,
      amount: '-800.000',
    },
    {
      type: 'REFUND_CANCELLED',
      at: '2026-12-23T09:20:00Z',
      by: DIRECTOR,
      paymentId: PAYMENT,
      family,
      paymentRecordedAt: null,
      method: 'CASH',
      amount: '50.000',
    },
  ],
  ...over,
});
