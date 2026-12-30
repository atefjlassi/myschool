// F-106 fixtures: the class of the spec, on 23/12/2026.
import type {
  ChequeItem,
  ChequePage,
  GridCell,
  GridPayment,
  GridStudent,
  LateFamily,
  LateFamilyPage,
  MoneyOverview,
  MoneyTotals,
  PaymentGrid,
} from '@/features/payments/types';
import { account, FAMILY, means, PAYMENT, SECRETARY, YEAR } from './payment-fixtures';

export const TENANT = '0193b1c2-7a00-7000-8000-00000000000a';
export const CLASS_A = '0193b1c2-7a00-7000-8000-000000000701';
export const CLASS_B = '0193b1c2-7a00-7000-8000-000000000702';
export const LEVEL = '0193b1c2-7a00-7000-8000-000000000801';
export const [meriem, yassine] = account().family.students;
export const nour = {
  ...meriem,
  id: '0193b1c2-7a00-7000-8000-000000000c03',
  matricule: '00200',
  firstNameFr: 'Nour',
  lastNameFr: 'Élleuch',
  firstNameAr: 'نور',
  lastNameAr: 'اللوش',
};

export const cell = (
  month: string,
  total: string,
  left: string,
  label: GridCell['label'],
  covered = '0.000',
): GridCell => ({
  month,
  total,
  left,
  covered,
  paid: (Number(total) - Number(left) - Number(covered)).toFixed(3),
  label,
});

export const row = (over: Partial<GridStudent> = {}): GridStudent => ({
  student: meriem,
  familyId: FAMILY,
  schoolClassId: CLASS_A,
  former: false,
  rejectedCheque: false,
  late: '212.000',
  credit: '0.000',
  cells: [
    cell('2026-10', '280.000', '0.000', 'PAID'),
    cell('2026-11', '280.000', '212.000', 'LATE'),
    cell('2026-12', '280.000', '280.000', 'UPCOMING'),
    cell('2027-01', '280.000', '0.000', 'COVERED_BY_CHEQUE', '280.000'),
  ],
  ...over,
});

export const paidRow = (month: string, from = row()): GridStudent => ({
  ...from,
  cells: from.cells.map((c) => (c.month === month ? cell(month, c.total, '0.000', 'PAID') : c)),
});

export const grid = (over: Partial<PaymentGrid> = {}): PaymentGrid => ({
  academicYearId: YEAR,
  academicYearLabel: '2026-2027',
  closed: false,
  months: ['2026-10', '2026-11', '2026-12', '2027-01'],
  currentMonth: '2026-12',
  earliestPaymentDate: '2026-12-16',
  classes: [
    { id: CLASS_A, name: '7ème A', levelShortCode: '7B' },
    { id: CLASS_B, name: '7ème B', levelShortCode: '7B' },
  ],
  students: [
    row(),
    row({
      student: yassine,
      late: '0.000',
      cells: [
        cell('2026-10', '252.000', '0.000', 'PAID'),
        cell('2026-11', '252.000', '0.000', 'PAID'),
        cell('2026-12', '252.000', '0.000', 'PAID'),
      ],
    }),
    row({ student: nour, schoolClassId: null, late: '0.000', cells: [] }),
  ],
  ...over,
});

export const gridPayment = (over: Partial<GridPayment> = {}): GridPayment => ({
  paymentId: PAYMENT,
  paymentVersion: 4,
  receipt: { academicYearLabel: '2026-2027', number: 57 },
  paymentDate: '2026-12-23',
  recordedBy: SECRETARY,
  means: means({
    method: 'CASH',
    amount: '280.000',
    bank: null,
    number: null,
    date: null,
    status: null,
    allowedActions: [],
  }),
  amountHere: '280.000',
  onlyThisMonth: true,
  undoUntil: null,
  canCancel: false,
  ...over,
});

export const lateFamily = (over: Partial<LateFamily> = {}): LateFamily => {
  const { family, guardians } = account();
  return {
    family,
    guardians,
    contact: { guardian: guardians[0], phone: '+21620000104' },
    students: [
      {
        student: meriem,
        className: '7ème A',
        levelShortCode: '7B',
        late: '280.000',
        former: false,
      },
      {
        student: yassine,
        className: '9ème B',
        levelShortCode: '9B',
        late: '342.000',
        former: false,
      },
    ],
    late: '622.000',
    lateSince: '2026-10-06',
    lateDays: 78,
    lateOfEarlierYears: '0.000',
    toCome: '2660.000',
    credit: '0.000',
    rejectedCheque: false,
    ...over,
  };
};
const page = { number: 0, size: 25, totalElements: 1, totalPages: 1 };
export const latePage = (content = [lateFamily()]): LateFamilyPage => ({ content, page });

export const cheque = (n: number, over: Partial<ChequeItem> = {}): ChequeItem => ({
  id: `0193b1c2-7a00-7000-8000-0000000e000${n}`,
  paymentId: PAYMENT,
  paymentVersion: n,
  receipt: { academicYearLabel: '2026-2027', number: 40 + n },
  family: account().family,
  method: 'CHEQUE',
  amount: `${n}00.500`,
  bank: 'BIAT',
  number: `120458${n}`,
  date: '2026-12-20',
  holderName: null,
  paymentDate: '2026-12-01',
  depositedOn: null,
  statusDate: null,
  rejectionReason: null,
  familyLate: null,
  allowedActions: ['CLEAR', 'REJECT', 'RETURN', 'DEPOSIT'],
  ...over,
});
export const chequePage = (content = [cheque(1), cheque(2)]): ChequePage => ({
  content,
  page,
  counts: [
    { group: 'TO_DEPOSIT', count: 2 },
    { group: 'UPCOMING', count: 5 },
    { group: 'DEPOSITED', count: 1 },
    { group: 'REJECTED', count: 0 },
  ],
  banks: ['BIAT', 'STB'],
});

export const overview = (over: Partial<MoneyOverview> = {}): MoneyOverview => ({
  charged: true,
  yearCharged: true,
  lateFamilies: 12,
  nextDueDate: '2027-01-05',
  cheques: [
    { group: 'TO_DEPOSIT', count: 3 },
    { group: 'UPCOMING', count: 5 },
    { group: 'DEPOSITED', count: 1 },
    { group: 'REJECTED', count: 0 },
  ],
  anyCheque: true,
  unpricedStudents: 0,
  ...over,
});
export const totals = (over: Partial<MoneyTotals> = {}): MoneyTotals => ({
  late: '9300.500',
  lateFamilies: 12,
  lateOfEarlierYears: '450.000',
  toCome: '41000.000',
  cheques: [
    { group: 'TO_DEPOSIT', count: 3, total: '1500.000' },
    { group: 'UPCOMING', count: 5, total: '2000.250' },
    { group: 'DEPOSITED', count: 1, total: '300.000' },
    { group: 'REJECTED', count: 1, total: '999.000' },
  ],
  foundLate: null,
  year: {
    academicYearLabel: '2026-2027',
    charged: '100000.000',
    paid: '50000.000',
    covered: '3800.250',
    late: '8850.500',
    toCome: '37349.250',
  },
  ...over,
});
