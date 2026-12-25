// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  account,
  CANTEEN_Y,
  MERIEM,
  NOVEMBER_M,
  OCTOBER_M,
  OCTOBER_Y,
  YASSINE,
  installment,
} from '../../../test/payment-fixtures';
import {
  addRow,
  emptyRow,
  type MeansRow,
  meansInput,
  nextMonthDay,
  placeErrors,
  proposalRequest,
  sharingErrors,
  totalOf,
  typedSharing,
  validate,
} from './form';
import { coverText, groupLines, installmentLine, receiptNumber, severalYears } from './format';

const row = (key: number, over: Partial<MeansRow>): MeansRow => ({
  ...emptyRow(key, 'CHEQUE'),
  ...over,
});
const plain = (text: string) => text.replace(/[\u2066-\u2069]|(?<=\d)\u00a0(?=\d)/g, '');
const TODAY = '2026-12-23';

describe('means of a payment (AC-3 to AC-5)', () => {
  it('sums exactly what binary floats get wrong', () => {
    const rows = [row(0, { amount: '0,1' }), row(1, { amount: '0.2' }), row(2, { amount: '' })];
    expect(totalOf(rows)).toBe('0.300');
    expect(totalOf([row(0, { amount: '999 999 999,999' }), row(1, { amount: '0,001' })])).toBe(
      '1000000000.000',
    );
  });

  it('another cheque keeps the bank and takes the next month; the rest is read on the paper', () => {
    const first = row(0, { bank: 'BIAT', number: '1', amount: '622', date: '2027-01-31' });
    expect(addRow([first], 'CHEQUE', 1, TODAY)[1]).toEqual(
      row(1, { bank: 'BIAT', date: '2027-02-28' }),
    );
    expect(nextMonthDay('2026-12-05')).toBe('2027-01-05');
  });

  it('replaces the empty cash field of the start, keeps a filled one, puts cash first', () => {
    const cash = emptyRow(0, 'CASH');
    expect(addRow([cash], 'TRANSFER', 1, TODAY)).toEqual([
      { ...emptyRow(1, 'TRANSFER'), date: TODAY },
    ]);
    expect(addRow([{ ...cash, amount: '5' }], 'CHEQUE', 1, TODAY)).toHaveLength(2);
    expect(addRow([row(1, {})], 'CASH', 2, TODAY)[0].method).toBe('CASH');
  });

  it('sends only what each method has, and an empty cash field not at all', () => {
    const rows = [
      emptyRow(0, 'CASH'),
      row(1, { amount: '622', bank: ' BIAT ', number: '1204581', date: '2026-10-05' }),
      { ...emptyRow(2, 'TRANSFER'), amount: '10,5', number: 'VIR-1', date: TODAY, bank: 'x' },
    ];
    expect(meansInput(rows)).toEqual([
      {
        method: 'CHEQUE',
        amount: '622.000',
        bank: 'BIAT',
        number: '1204581',
        date: '2026-10-05',
        holderName: null,
      },
      {
        method: 'TRANSFER',
        amount: '10.500',
        bank: null,
        number: 'VIR-1',
        date: TODAY,
        holderName: null,
      },
    ]);
    // Bank, number and holder are not sent to the proposal.
    expect(proposalRequest(rows, null)).toEqual({
      means: [
        { method: 'CHEQUE', amount: '622.000', date: '2026-10-05' },
        { method: 'TRANSFER', amount: '10.500' },
      ],
    });
    expect(proposalRequest([emptyRow(0, 'CASH')], null)).toBeNull();
  });
});

describe('validate', () => {
  const check = (rows: MeansRow[], date = TODAY, typed: Record<string, string> | null = null) =>
    validate({ rows, date, typed }, account(), TODAY);

  it('asks for what each method needs', () => {
    expect(check([emptyRow(0, 'CASH')])).toEqual({ 'm0.amount': 'amount' });
    expect(check([{ ...emptyRow(0, 'CASH'), amount: '0' }])).toEqual({ 'm0.amount': 'zero' });
    expect(
      check([emptyRow(0, 'CASH'), row(1, {}), row(2, { method: 'BILL_OF_EXCHANGE' })]),
    ).toEqual({
      'm1.amount': 'amount',
      'm1.bank': 'bank',
      'm1.number': 'number',
      'm1.date': 'date',
      'm2.amount': 'amount',
      'm2.date': 'date',
    });
    expect(check([row(3, { method: 'TRANSFER', amount: '1', date: TODAY })])).toEqual({
      'm3.number': 'reference',
    });
  });

  it('AC-11: not in the future, not before the first date of the role', () => {
    const cash = [{ ...emptyRow(0, 'CASH'), amount: '1' }];
    expect(check(cash, '2026-12-24')).toEqual({ paymentDate: 'future' });
    expect(check(cash, '2026-12-15')).toEqual({ paymentDate: 'old' });
    expect(check(cash, '')).toEqual({ paymentDate: 'date' });
    expect(check(cash, '2026-12-16')).toEqual({});
  });

  it('AC-8: a line never takes more than what is left, the lines never more than the money', () => {
    const { installments } = account();
    const typed = { [OCTOBER_M.id]: '212,001', [OCTOBER_Y.id]: '100' };
    expect(sharingErrors(typed, installments, '1000.000')).toEqual({
      [`share.${OCTOBER_M.id}`]: 'over',
    });
    expect(sharingErrors({ [OCTOBER_M.id]: '100,001' }, installments, '100.000')).toEqual({
      sharing: 'sum',
    });
    expect(typedSharing({ [OCTOBER_M.id]: '0', [OCTOBER_Y.id]: '1,5' }, installments)).toEqual([
      { installmentId: OCTOBER_Y.id, amount: '1.500', left: '252.000' },
    ]);
  });
});

it('puts the refusals of the API on the rows that were sent', () => {
  const rows = [
    emptyRow(0, 'CASH'),
    row(7, { amount: '1' }),
    { ...emptyRow(8, 'TRANSFER'), amount: '2' },
  ];
  const sharing = [{ installmentId: OCTOBER_M.id, amount: '1.000', left: '212.000' }];
  expect(
    placeErrors(
      {
        'means[0].bank': 'validation.required',
        'means[1].number': 'validation.required',
        'sharing[0]': 'payment.exceedsInstallment',
        paymentDate: 'payment.dateNotAllowed',
        payerGuardianId: 'validation.invalid',
        familyId: 'validation.invalid',
      },
      rows,
      sharing,
    ),
  ).toEqual({
    'm7.bank': 'bank',
    'm8.number': 'reference',
    [`share.${OCTOBER_M.id}`]: 'over',
    paymentDate: 'old',
    payer: 'invalid',
    form: 'invalid',
  });
});

describe('texts', () => {
  const lines = [
    installmentLine(OCTOBER_M, '212.000'),
    installmentLine(OCTOBER_Y, '252.000'),
    installmentLine(CANTEEN_Y, '90.000'),
    installmentLine(NOVEMBER_M, '68.000'),
  ];
  const nameOf = (id: string) => ({ [MERIEM]: 'Meriem', [YASSINE]: 'Yassine' })[id] ?? '';

  it('one row per month and child, with "sur" when a part is paid', () => {
    const groups = groupLines(lines, 'fr');
    expect(groups.map((g) => [g.month, g.amount, g.partOf, g.fees.join('+')])).toEqual([
      ['2026-10', '212.000', '280.000', 'Scolarité'],
      ['2026-10', '342.000', null, 'Scolarité+Cantine'],
      ['2026-11', '68.000', '280.000', 'Scolarité'],
    ]);
  });

  it('"Couvre" as in the example of the spec, in both languages', () => {
    expect(plain(coverText(groupLines(lines, 'fr'), nameOf, 'fr'))).toBe(
      'octobre (Meriem 212,000, Yassine 342,000), novembre (Meriem 68,000)',
    );
    expect(plain(coverText(groupLines(lines, 'ar'), nameOf, 'ar'))).toBe(
      'أكتوبر (Meriem 212,000، Yassine 342,000)، نوفمبر (Meriem 68,000)',
    );
  });

  it('two Octobers need their year', () => {
    expect(severalYears([OCTOBER_M, NOVEMBER_M])).toBe(false);
    expect(severalYears([OCTOBER_M, installment(9, '2027-10', MERIEM, '1.000')])).toBe(true);
    expect(severalYears([])).toBe(false);
  });

  it('receipt number with five digits, or more', () => {
    const number = (n: number) =>
      plain(receiptNumber({ academicYearLabel: '2026-2027', number: n }));
    expect(number(42)).toBe('2026-2027 / 00042');
    expect(number(123456)).toBe('2026-2027 / 123456');
  });
});
