import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { choose } from '../../../test/choose';
import { renderWithIntl } from '../../../test/intl';
import { account, BALANCE, NOVEMBER_M } from '../../../test/payment-fixtures';
import { NewPaymentButton } from '../payments/components/FamilyMoney';
import type { AccountInstallment, FamilyBalance } from '../payments/types';
import { ArchiveDialog, ChangeEstablishmentDialog } from '../students/components/StudentDialogs';
import { EffectBox } from './components/bits';
import { LevelEffect, NO_LEVEL_FEES } from './components/DialogEffects';
import { FamilyFeesCard } from './components/FamilyFeesCard';
import { FamilyMoneySide } from './components/FamilyMoneySide';
import { FeeReviewsView } from './components/FeeReviewsView';
import { DECIDE_LATER, paidBlocked } from './components/PaidMonths';
import { StudentFeesView } from './components/StudentFeesView';
import { sumMoney } from './student';
import type { FamilyFeesData, StudentFeesData } from './student-data';
import { yearStrip } from './year-strip';
import type { FeePlan, FeeReview, Installment, StudentFeeEffect, StudentFees } from './types';

// F-105 screens 8a to 8d: what the payments change on the screens of F-103 and F-104.
const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => nav,
  Link: ({ prefetch, ...props }: React.ComponentProps<'a'> & { prefetch?: boolean }) => {
    void prefetch;
    return <a {...props} />;
  },
}));
const TODAY = '2026-12-23';
vi.mock('@/lib/dates', async (original) => {
  const real = await original<typeof import('@/lib/dates')>();
  return {
    ...real,
    todayInTunis: (now?: Date) => (now ? real.todayInTunis(now) : '2026-12-23'),
  };
});

const plain = (e: Element) =>
  (e.textContent ?? '').replace(/[\u2066-\u2069]/g, '').replace(/[\u202f\u00a0]/g, ' ');
const text = (id: string) => plain(screen.getByTestId(id));

const installment = (month: string, over: Partial<Installment> = {}): Installment => ({
  id: `i-${month}`,
  version: 0,
  feeId: 'tui',
  feeNameFr: 'Scolarité',
  feeNameAr: 'معلوم الدراسة',
  kind: 'TUITION',
  periodKey: month,
  startDate: `${month}-01`,
  dueDate: `${month}-05`,
  alreadyDue: false,
  listAmount: '280.000',
  amount: '280.000',
  paid: '0.000',
  covered: '0.000',
  left: '280.000',
  coveredBy: [],
  label: month < '2027-01' ? 'LATE' : 'UPCOMING',
  corrections: [],
  allowedActions: ['CORRECT'],
  ...over,
});
const paidOff = { paid: '280.000', left: '0.000', label: 'PAID' } as const;
const byCheque = {
  covered: '280.000',
  left: '0.000',
  coveredBy: ['CHEQUE'],
  label: 'COVERED_BY_CHEQUE',
} satisfies Partial<Installment>;
const canteen = { id: 'can', feeId: 'can', feeNameFr: 'Cantine', amount: '90.000' };

describe('label of a month (AC-16)', () => {
  const label = (...items: Installment[]) => sumMoney(items, TODAY).label;
  it('is the first that fits, on the sums', () => {
    expect(label(installment('2027-01', paidOff))).toBe('PAID');
    expect(label(installment('2027-01', byCheque))).toBe('COVERED_BY_CHEQUE');
    expect(label(installment('2027-01', { ...byCheque, coveredBy: ['BILL_OF_EXCHANGE'] }))).toBe(
      'COVERED_BY_BILL',
    );
    expect(
      label(
        installment('2027-01', byCheque),
        installment('2027-01', { ...byCheque, coveredBy: ['BILL_OF_EXCHANGE'] }),
      ),
    ).toBe('COVERED_BY_BOTH');
    // Something is not cashed yet: not "Payé".
    expect(label(installment('2027-01', paidOff), installment('2027-01', byCheque))).toBe(
      'COVERED_BY_CHEQUE',
    );
    expect(label(installment('2026-12'), installment('2026-12', paidOff))).toBe('LATE');
    expect(label(installment('2027-01'), installment('2027-01', paidOff))).toBe('PARTIAL');
    expect(label(installment('2027-01'))).toBe('UPCOMING');
    expect(label(installment('2027-01', { amount: '0.000', left: '0.000', label: null }))).toBe(
      null,
    );
  });

  it('a day due today is not late', () => {
    expect(sumMoney([installment('2026-12', { dueDate: TODAY })], TODAY).label).toBe('UPCOMING');
  });
});

const STUDENT = {
  id: 'u1',
  matricule: '00132',
  lastNameFr: 'Ben Salah',
  firstNameFr: 'Yassine',
  lastNameAr: 'بن صالح',
  firstNameAr: 'ياسين',
  className: '7B2',
};
const SCHOOL = { id: 'e1', nameFr: 'Collège', nameAr: 'المدرسة' };
const FEES: StudentFees = {
  version: 3,
  student: STUDENT,
  academicYearId: 'y1',
  academicYearLabel: '2026-2027',
  establishment: SCHOOL,
  state: 'CHARGED',
  firstMonth: '2026-09',
  total: '930.000',
  paid: '380.000',
  covered: '90.000',
  left: '460.000',
  familyId: 'f1',
  familyCredit: '75.500',
  installments: [
    installment('2026-11', paidOff),
    installment('2026-12', { paid: '100.000', left: '180.000' }),
    installment('2026-12', { ...byCheque, ...canteen, covered: '90.000' }),
    installment('2027-01'),
  ],
  subscriptions: [
    {
      id: 'sub1',
      version: 0,
      student: STUDENT,
      schoolServiceId: 's1',
      fromMonth: '2026-10',
      toMonth: null,
      current: true,
      priceMissing: false,
      canEnd: true,
    },
  ],
  discounts: [],
  canManage: true,
};
const MONTHS = ['2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02', '2027-03'];
const PLAN = {
  id: 'p1',
  version: 1,
  establishmentId: 'e1',
  academicYearId: 'y1',
  status: 'ACTIVE',
  billingStartMonth: '2026-09',
  dueDay: 5,
  activatedAt: null,
  closed: false,
  canEdit: true,
  fees: [],
  discountRules: {
    sibling: [],
    staff: null,
    siblingFeeIds: [],
    staffFeeIds: [],
    upcoming: [],
  },
} as FeePlan;
const ok = () => Promise.resolve({ ok: true as const });
const actions = {
  subscribe: vi.fn(ok),
  endSubscription: vi.fn(ok),
  cancelSubscription: vi.fn(ok),
  giveDiscount: vi.fn(ok),
  endDiscount: vi.fn(ok),
  correct: vi.fn(ok),
  setFirstMonth: vi.fn(ok),
};
const show = (
  fees: Partial<StudentFees> = {},
  { locale = 'fr' as 'fr' | 'ar', manage = true, former = false, canPay = true } = {},
) => {
  const data: StudentFeesData = {
    failed: false,
    choices: [],
    chosenId: 'en1',
    view: {
      fees: { ...FEES, ...fees },
      plan: PLAN,
      services: [{ id: 's1', nameFr: 'Cantine', nameAr: 'المطعم', active: true }],
      months: MONTHS,
      levelId: 'l7',
      canSubscribe: true,
      canManage: manage,
      canCorrect: manage,
      children: [],
    },
  };
  return renderWithIntl(
    <StudentFeesView
      tenantId="t1"
      student={{ id: 'u1', name: 'Yassine Ben Salah', familyId: 'f1' }}
      data={data}
      today={TODAY}
      canPay={canPay}
      former={former}
      actions={actions}
    />,
    locale,
  );
};

const JANUARY: AccountInstallment = {
  id: 'i-2027-01',
  studentId: 'u1',
  academicYearId: 'y1',
  academicYearLabel: '2026-2027',
  feeNameFr: 'Scolarité',
  feeNameAr: 'معلوم الدراسة',
  kind: 'TUITION',
  periodKey: '2027-01',
  dueDate: '2027-01-05',
  amount: '280.000',
  paid: '280.000',
  covered: '0.000',
  left: '0.000',
  label: 'PAID',
};
const EFFECT: StudentFeeEffect = {
  totalBefore: '930.000',
  totalAfter: '930.000',
  difference: '0.000',
  staysDue: '930.000',
  cancelled: '0.000',
  onceFees: [],
  subscriptionsEnded: 0,
  priceMissing: false,
  correctedKept: 0,
  dueKept: 0,
  paidKept: 1,
  paidInstallments: [JANUARY],
  balanceBefore: BALANCE,
  balanceAfter: BALANCE,
  blockedBy: null,
};
const RELEASED: FamilyBalance = {
  ...BALANCE,
  paid: '620.000',
  credit: '280.000',
  refundableCredit: '280.000',
};
const asked: Array<Record<string, unknown>> = [];
/** `/bff/fee-effects`: the balance follows the choice. */
function answer(effect: Partial<StudentFeeEffect> | null = {}) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      if (path !== '/bff/fee-effects') return new Response('{}', { status: 500 });
      asked.push(body.request);
      if (!effect) return new Response('{}', { status: 500 });
      const release = body.request.paidInstallmentsChoice === 'RELEASE';
      return Response.json({
        effect: { ...EFFECT, ...(release && { balanceAfter: RELEASED }), ...effect },
      });
    }),
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  asked.length = 0;
  answer();
});

describe('tab Frais (8a)', () => {
  it('shows paid, covered, left and the credit of the family, never added (AC-17)', () => {
    show();
    expect(text('fees-balance')).toBe(
      'Payé380,000Couvert, pas encore encaissé90,000Reste à payer460,000Avoir de la famille75,500',
    );
    expect(text('fees-total')).toBe('930,000');
    expect(screen.getByTestId('student-new-payment')).toHaveAttribute(
      'href',
      '/payments/new?establishment=e1&family=f1',
    );
    expect(screen.getByTestId('student-family-page')).toHaveAttribute('href', '/families/f1');
  });

  it('says what is late today, and how much', () => {
    const { unmount } = show();
    expect(text('fees-late')).toBe('En retard aujourd’hui180,000 DT');
    unmount();
    const later = show({ installments: [installment('2027-01')] });
    expect(text('fees-late')).toBe('Rien en retard');
    later.unmount();
    show({ installments: [installment('2026-11', paidOff)] });
    expect(text('fees-late')).toBe('Tout est réglé');
  });

  it('opens the late month, with a label for it and for each installment (AC-16)', () => {
    show();
    const december = screen.getByTestId('fees-month-row');
    expect(december).toHaveAttribute('data-month', '2026-12');
    expect(within(december).getAllByTestId('installment-label').map(plain)).toEqual([
      'En retard',
      'En retard',
      'Couvert par chèque',
    ]);
    expect(plain(within(december).getByTestId('month-left'))).toBe('reste 180,000');
    expect(within(december).getAllByTestId('installment-money').map(plain)).toEqual([
      'payé 100,000 · couvert 0,000 · reste 180,000',
      'payé 0,000 · couvert 90,000 · reste 0,000',
    ]);
  });

  it('has a box per month, with its state in words, that shows the fees of the month', async () => {
    const user = userEvent.setup();
    show({ installments: [installment('2026-11', paidOff), installment('2027-01')] });
    const boxes = within(screen.getByTestId('year-strip')).getAllByRole('listitem');
    expect(boxes).toHaveLength(3);
    // Nothing is charged in December.
    expect(plain(boxes[1])).toContain('décembre 2026 : rien à payer');
    expect(within(boxes[1]).queryByRole('button')).not.toBeInTheDocument();
    const november = screen.getByTestId('strip-2026-11');
    expect(november).toHaveAccessibleName(/novembre 2026 : Payé, .*280,000/);
    expect(screen.getByTestId('strip-2027-01')).toHaveAttribute('aria-pressed', 'true');
    await user.click(november);
    expect(november).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('fees-month-row')).toHaveAttribute('data-month', '2026-11');
    expect(text('strip-legend')).toBe('PayéÀ venir');
  });

  it('in Arabic; in a former school a payment is possible, the family page is not', () => {
    show({}, { locale: 'ar', former: true });
    expect(text('fees-balance')).toContain('الرصيد الدائن للعائلة');
    expect(screen.getAllByTestId('installment-label').map(plain)).toContain('مغطى بصك');
    expect(screen.getByTestId('student-new-payment')).toBeInTheDocument();
    expect(screen.queryByTestId('student-family-page')).not.toBeInTheDocument();
  });

  it('a suspended organization has no "Nouveau paiement"', () => {
    show({}, { canPay: false });
    expect(screen.queryByTestId('student-new-payment')).not.toBeInTheDocument();
  });
});

describe('correction and first month with money on them (AC-29, AC-33)', () => {
  it('says what becomes credit below the paid amount, and what is due above it', async () => {
    answer({ balanceAfter: RELEASED, paidInstallments: [] });
    const user = userEvent.setup();
    show({ installments: [installment('2026-12', paidOff)] });
    await user.click(screen.getByTestId('installment-correct'));
    const amount = screen.getByTestId('correct-amount');
    await user.clear(amount);
    await user.type(amount, '200,5');
    await waitFor(() => expect(text('correct-credit')).toBe('79,500 DT'));
    expect(text('correct-received')).toBe('280,000 DT');
    expect(text('effect-credit')).toBe('0,000 → 280,000');
    expect(screen.queryByTestId('correct-left')).not.toBeInTheDocument();
    await user.clear(amount);
    await user.type(amount, '300');
    await waitFor(() => expect(text('correct-left')).toBe('20,000 DT'));
    await user.type(screen.getByTestId('correct-reason'), 'Accord');
    await user.click(screen.getByTestId('correct-installment-save'));
    expect(actions.correct).toHaveBeenCalledWith(expect.objectContaining({ amount: '300.000' }));
  });

  it('says nothing about money when nothing is paid', async () => {
    answer({ paidInstallments: [], paidKept: 0 });
    const user = userEvent.setup();
    show({ installments: [installment('2026-12')] });
    await user.click(screen.getByTestId('installment-correct'));
    await user.clear(screen.getByTestId('correct-amount'));
    await user.type(screen.getByTestId('correct-amount'), '10');
    await screen.findByTestId('effect-total');
    expect(screen.queryByTestId('correct-received')).not.toBeInTheDocument();
    expect(screen.queryByTestId('money-effect')).not.toBeInTheDocument();
  });

  it('first month: the number of paid months kept', async () => {
    answer({ paidInstallments: [], paidKept: 2 });
    const user = userEvent.setup();
    show();
    await user.click(screen.getByTestId('first-month-edit'));
    await choose(screen.getByTestId('first-month-from'), '2026-12');
    expect(await screen.findByTestId('fee-effect-paid')).toHaveTextContent('2');
    expect(screen.getByTestId('first-month')).toHaveTextContent('sauf ceux déjà payés');
  });
});

describe('dialogs that stop fees (AC-30, AC-31)', () => {
  const running = { establishmentId: 'e1', academicYearId: 'y1', studentId: 'u1', laterYears: [] };
  const archive = (canDecide: boolean, locale: 'fr' | 'ar' = 'fr') => {
    const onSubmit = vi.fn();
    renderWithIntl(
      <ArchiveDialog
        open
        name="Yassine"
        runningFees={{ ...running, canDecide }}
        pending={false}
        failure={null}
        onSubmit={onSubmit}
        onClose={vi.fn()}
      />,
      locale,
    );
    return onSubmit;
  };

  it('archive: "plus tard" first; release shows the credit before it can be confirmed', async () => {
    const user = userEvent.setup();
    const onSubmit = archive(true);
    expect(await screen.findByTestId('paid-LATER')).toBeChecked();
    expect(text('paid-months-total')).toBe('280,000 DT');
    expect(text('paid-months-list')).toBe('janvier (280,000)');
    expect(text('effect-credit')).toBe('0,000 sans changement');
    await user.click(screen.getByTestId('archive-reason-LEFT'));

    await user.click(screen.getByTestId('paid-RELEASE'));
    // The months stay on the screen while the effect is calculated again.
    expect(screen.getByTestId('paid-RELEASE')).toBeChecked();
    expect(screen.getByTestId('archive-confirm')).toBeDisabled();
    await waitFor(() => expect(text('effect-credit')).toBe('0,000 → 280,000'));
    expect(asked.at(-1)).toMatchObject({ action: 'ARCHIVE', paidInstallmentsChoice: 'RELEASE' });
    await waitFor(() => expect(screen.getByTestId('archive-confirm')).toBeEnabled());
    await user.click(screen.getByTestId('archive-confirm'));
    expect(onSubmit).toHaveBeenCalledWith({
      archivedOn: TODAY,
      reason: 'LEFT',
      paidInstallmentsChoice: 'RELEASE',
    });
  });

  it('AC-35: credit of the family that paid before a change of family, without a name', async () => {
    answer({ creditToOtherFamily: '280.000' });
    archive(true, 'ar');
    expect(plain(await screen.findByTestId('credit-other-family'))).toBe(
      'رصيد دائن للعائلة التي دفعت هذه الأقساط، قبل أن يغيّر التلميذ العائلة: 280,000 د.ت. لا يُحتسب في المبالغ أعلاه.',
    );
  });

  it('AC-35: the same in "Corriger une échéance"', async () => {
    answer({ creditToOtherFamily: '280.000', paidInstallments: [] });
    const user = userEvent.setup();
    show({ installments: [installment('2026-12', paidOff)] });
    await user.click(screen.getByTestId('installment-correct'));
    await user.clear(screen.getByTestId('correct-amount'));
    await user.type(screen.getByTestId('correct-amount'), '0');
    expect(plain(await screen.findByTestId('credit-other-family'))).toBe(
      'Avoir pour la famille qui a payé ces échéances, avant que l’élève change de famille : 280,000 DT. Il n’est pas compté ci-dessus.',
    );
  });

  it('archive by a secretary: no choice, the direction decides, nothing is sent', async () => {
    const user = userEvent.setup();
    const onSubmit = archive(false);
    expect(await screen.findByTestId('paid-months-direction')).toHaveTextContent(
      'La direction décidera',
    );
    expect(screen.queryByTestId('paid-KEEP')).not.toBeInTheDocument();
    expect(asked[0]).not.toHaveProperty('paidInstallmentsChoice');
    await user.click(screen.getByTestId('archive-reason-LEFT'));
    await user.click(screen.getByTestId('archive-confirm'));
    expect(onSubmit).toHaveBeenCalledWith({ archivedOn: TODAY, reason: 'LEFT' });
  });

  it('a calculation that failed never blocks "plus tard"', async () => {
    answer(null);
    archive(true, 'ar');
    await waitFor(() =>
      expect(screen.getByTestId('fee-effect')).toHaveAttribute('data-status', 'failed'),
    );
    expect(screen.getByTestId('archive-confirm')).toBeEnabled();
    expect(paidBlocked(DECIDE_LATER)).toBe(false);
    expect(paidBlocked({ choice: 'RELEASE', seen: false })).toBe(true);
  });

  it('nothing paid later: no question, only the balance', async () => {
    answer({ paidInstallments: [], paidKept: 0 });
    archive(true);
    expect(await screen.findByTestId('money-effect')).toBeInTheDocument();
    expect(screen.queryByTestId('paid-months')).not.toBeInTheDocument();
  });

  it('move: keep is sent; the credit stays in the former school (AC-32)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string, init: RequestInit) => {
        if (path !== '/bff/fee-effects') return new Response('{}', { status: 500 });
        asked.push(JSON.parse(String(init.body)).request);
        return Response.json({ effect: EFFECT });
      }),
    );
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    renderWithIntl(
      <ChangeEstablishmentDialog
        open
        name="Yassine"
        options={[{ id: 'e2', label: 'École Ariana' }]}
        runningFees={{ ...running, canDecide: true }}
        pending={false}
        failure={null}
        onSubmit={onSubmit}
        onClose={vi.fn()}
      />,
    );
    await choose(screen.getByTestId('est-new'), 'e2');
    await user.click(await screen.findByTestId('paid-KEEP'));
    await waitFor(() => expect(screen.getByTestId('establishment-confirm')).toBeEnabled());
    expect(screen.getByTestId('establishment-dialog')).toHaveTextContent(
      'L’avoir reste dans cet établissement.',
    );
    await user.click(screen.getByTestId('establishment-confirm'));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ establishmentId: 'e2', paidInstallmentsChoice: 'KEEP' }),
    );
  });

  it('change of level: the words of the new price; the plan says who decides', async () => {
    const Level = ({ canEdit }: { canEdit: boolean }) => {
      const [paid, setPaid] = useState(DECIDE_LATER);
      return (
        <LevelEffect
          feeRef={running}
          plan={{ ...PLAN, canEdit }}
          sameLevel={false}
          levelId="l8"
          date={TODAY}
          fromStart={false}
          months={MONTHS}
          value={NO_LEVEL_FEES}
          onChange={vi.fn()}
          paid={{ value: paid, onChange: setPaid }}
        />
      );
    };
    const { unmount } = renderWithIntl(<Level canEdit />);
    expect(await screen.findByTestId('paid-months')).toHaveTextContent(
      'Libérer : appliquer le nouveau prix (trop payé : avoir ; pas assez : à payer)',
    );
    expect(screen.getByTestId('paid-months')).toHaveTextContent('(à l’ancien prix)');
    unmount();
    renderWithIntl(<Level canEdit={false} />, 'ar');
    expect(await screen.findByTestId('paid-months-direction')).toHaveTextContent('القرار للإدارة');
  });

  it('end of a subscription: the choice goes with the last month', async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByTestId('subscription-end'));
    await user.click(await screen.findByTestId('paid-RELEASE'));
    await waitFor(() => expect(screen.getByTestId('end-subscription-save')).toBeEnabled());
    await user.click(screen.getByTestId('end-subscription-save'));
    expect(actions.endSubscription).toHaveBeenCalledWith(
      expect.objectContaining({ lastMonth: '2026-12', paidInstallmentsChoice: 'RELEASE' }),
    );
  });
});

describe('family page (8b)', () => {
  const E2 = { id: 'e2', nameFr: 'École Ariana', nameAr: 'مدرسة أريانة' };
  const child = {
    ...STUDENT,
    inScope: true,
    status: 'ACTIVE' as const,
    establishment: SCHOOL,
    academicYearId: 'y1',
    state: 'CHARGED' as const,
    total: '930.000',
    left: '460.000',
  };
  const data = (over: Partial<FamilyFeesData['fees']> = {}): FamilyFeesData => ({
    canManage: false,
    months: [],
    plans: [],
    strips: {},
    fees: {
      children: [child],
      total: '930.000',
      balances: [{ ...BALANCE, left: '460.000', establishment: SCHOOL }],
      complete: true,
      canManage: false,
      ...over,
    },
  });
  const money = (over = {}) => ({
    accounts: [],
    payments: [],
    refunds: [],
    actions: { spendCredit: vi.fn(ok), refund: vi.fn(ok) },
    ...over,
  });
  const view = (value: FamilyFeesData, extra = money(), locale: 'fr' | 'ar' = 'fr') =>
    renderWithIntl(
      <>
        <FamilyFeesCard tenantId="t1" data={value} money={extra} />
        <FamilyMoneySide
          tenantId="t1"
          familyId="f1"
          data={value}
          money={extra}
          actions={{ mark: vi.fn(ok), unmark: vi.fn(ok) }}
        />
      </>,
      locale,
    );

  it('one school: its balance, what is left per child, no table', () => {
    view(data());
    expect(text('family-balance-left')).toBe('460,000');
    expect(text('family-left')).toBe('reste 460,000sur 930,000');
    expect(screen.queryByTestId('family-schools')).not.toBeInTheDocument();
    // The balance above says it already.
    expect(screen.queryByTestId('family-fees-total')).not.toBeInTheDocument();
    expect(screen.getByTestId('family-payments')).toHaveTextContent('Aucun paiement');
    expect(screen.queryByTestId('family-credit')).not.toBeInTheDocument();
  });

  it('two schools: the balance has its name, a table gives both, then the whole family', () => {
    view(
      data({
        balances: [
          { ...BALANCE, left: '460.000', establishment: SCHOOL },
          { ...BALANCE, left: '1000.500', credit: '20.000', establishment: E2 },
        ],
      }),
    );
    expect(screen.getAllByTestId('family-school').map(plain)).toEqual([
      'Collège900,000700,000460,000',
      'École Ariana900,000700,0001 000,500',
    ]);
    expect(text('family-fees-total')).toBe('1 460,500 DT');
    expect(screen.getByTestId('family-fees')).toHaveTextContent('Reste à payer, toute la famille');
    // The rest is not of this school year.
    expect(text('family-other-years')).toBe('Autres années scolairesreste 1 000,500');
    expect(text('family-credit')).toContain('Avoir, École Ariana : 20,000 DT');
  });

  it('credit: the buttons are those the API allows; the part not cashed is said (AC-24…AC-27)', async () => {
    const balance = {
      ...BALANCE,
      credit: '100.000',
      refundableCredit: '60.000',
    };
    const value = data({ balances: [{ ...balance, establishment: SCHOOL }] });
    const of = (allowedActions: Array<'USE_CREDIT' | 'REFUND'>) =>
      money({
        accounts: [account({ establishment: SCHOOL, balance, allowedActions })],
      });
    const secretary = view(value, of(['USE_CREDIT']));
    expect(text('credit-not-cashed')).toBe(' Dont pas encore encaissé : 40,000 DT.');
    expect(screen.getByTestId('credit-use')).toBeInTheDocument();
    expect(screen.queryByTestId('credit-refund')).not.toBeInTheDocument();
    secretary.unmount();
    view(value, of(['USE_CREDIT', 'REFUND']));
    const user = userEvent.setup();
    await user.click(screen.getByTestId('credit-refund'));
    expect(screen.getByTestId('refund-credit')).toHaveTextContent('60,000');
  });

  it('last payments and refunds, in Arabic too; a failure is said', () => {
    const payment = {
      id: 'pay1',
      establishment: SCHOOL,
      paymentDate: '2026-12-20',
      recordedAt: '2026-12-20T10:00:00Z',
      receipt: { academicYearLabel: '2026-2027', number: 42 },
      family: account().family,
      methods: [
        { method: 'CASH', count: 1 },
        { method: 'CHEQUE', count: 2 },
      ],
      status: 'CANCELLED',
      recordedBy: { userId: 'x' },
      total: '622.000',
    };
    const refund = {
      type: 'REFUND',
      paymentId: 'pay1',
      refundId: 'r1',
      at: '2026-12-21T10:00:00Z',
      by: { userId: 'x' },
      establishment: SCHOOL,
      family: account().family,
      method: 'CASH',
      amount: '20.000',
      reason: 'x',
    };
    const extra = money({ payments: [payment], refunds: [refund] });
    const { unmount } = view(data(), extra);
    expect(text('family-payment')).toBe(
      '2026-2027 / 00042Annulé20/12/2026 · Espèces + Chèque622,000',
    );
    expect(text('family-refund')).toBe('Remboursement21/12/2026 · Espèces−20,000');
    unmount();
    const arabic = view(data(), extra, 'ar');
    expect(text('family-payments')).toContain('آخر الدفوعات');
    arabic.unmount();
    view(data(), money({ payments: null }));
    expect(within(screen.getByTestId('family-payments')).getByRole('alert')).toBeInTheDocument();
  });

  it('"Nouveau paiement": a link for one school, the choice for several, nothing when suspended', async () => {
    const user = userEvent.setup();
    const button = (schools: React.ComponentProps<typeof NewPaymentButton>['schools']) =>
      renderWithIntl(<NewPaymentButton familyId="f1" schools={schools} />);
    const one = button([{ id: 'e1', name: 'Collège', left: '1.000' }]);
    expect(screen.getByTestId('family-new-payment')).toHaveAttribute(
      'href',
      '/payments/new?establishment=e1&family=f1',
    );
    one.unmount();
    const several = button([
      { id: 'e1', name: 'Collège', left: '460.000' },
      { id: 'e2', name: 'École Ariana', left: null },
    ]);
    await user.click(screen.getByTestId('family-new-payment'));
    expect(screen.getByTestId('pick-establishment')).toHaveTextContent('Pour quel établissement ?');
    const options = screen.getAllByTestId('pick-establishment-option');
    expect(options.map(plain)).toEqual(['Collège · reste 460,000 DT', 'École Ariana']);
    expect(options[1]).toHaveAttribute('href', '/payments/new?establishment=e2&family=f1');
    several.unmount();
    button([]);
    expect(screen.queryByTestId('family-new-payment')).not.toBeInTheDocument();
  });

  it('says what is late in every school, or nothing when one did not answer', () => {
    const late = account({
      installments: [
        { ...NOVEMBER_M, id: 'a', dueDate: '2025-05-05', left: '100.500' },
        { ...NOVEMBER_M, id: 'b', dueDate: '2026-12-05', left: '200.000' },
        { ...NOVEMBER_M, id: 'c', dueDate: '2027-01-05', left: '300.000' },
      ],
    });
    const { unmount } = view(data(), money({ accounts: [late] }));
    expect(text('family-late')).toBe('En retard aujourd’hui300,500 DT');
    unmount();
    view(data());
    expect(screen.queryByTestId('family-late')).not.toBeInTheDocument();
  });

  it('gives the year of each child, on the same months', () => {
    const strips = {
      u1: yearStrip([installment('2026-11', paidOff), installment('2026-12')], TODAY),
      u2: yearStrip([installment('2027-01')], TODAY),
    };
    view({
      ...data({ children: [child, { ...child, id: 'u2', firstNameFr: 'Mariem' }] }),
      strips,
    });
    const rows = screen.getAllByTestId('year-strip');
    expect(rows.map((r) => within(r).getAllByRole('listitem').length)).toEqual([3, 3]);
    expect(plain(rows[0])).toContain('décembre 2026 : En retard, reste 280,000 sur 280,000');
    expect(plain(rows[1])).toContain('décembre 2026 : rien à payer');
    expect(within(rows[0]).queryByRole('button')).not.toBeInTheDocument();
  });

  it('a family without a student keeps its money (AC-35)', () => {
    view(data({ children: [] }));
    expect(screen.getByTestId('family-balance')).toBeInTheDocument();
    expect(screen.queryByTestId('family-fees')).not.toBeInTheDocument();
    expect(screen.queryByTestId('staff-mark')).not.toBeInTheDocument();
  });
});

describe('"À vérifier" (8c, AC-31)', () => {
  const review = (over: Partial<FeeReview> = {}): FeeReview => ({
    id: 'r1',
    version: 2,
    type: 'PAID_AFTER_DEPARTURE',
    status: 'OPEN',
    student: STUDENT,
    establishment: SCHOOL,
    academicYearId: 'y1',
    createdAt: '2026-12-18T10:00:00Z',
    createdBy: { userId: 'u9', displayName: 'Hela Zouari' },
    eventDate: '2026-12-18',
    movedAway: false,
    installments: [installment('2027-01', paidOff), installment('2027-02', byCheque)],
    ...over,
  });
  const view = (item: FeeReview, locale: 'fr' | 'ar' = 'fr') => {
    const action = vi.fn(async () => ({ ok: true as const, version: 3 }));
    const result = renderWithIntl(
      <FeeReviewsView
        tenantId="t1"
        reviews={{
          content: [item],
          page: { number: 0, size: 25, totalElements: 1, totalPages: 1 },
        }}
        months={{}}
        showEstablishment={false}
        readOnly={false}
        action={action}
      />,
      locale,
    );
    return { action, ...result };
  };

  it('says what happened, who did it, and the paid months', () => {
    const { unmount } = view(review());
    const item = text('review-item');
    expect(item).toContain('Échéances déjà payées');
    expect(item).toContain('Archivé le 18 décembre 2026 par Hela Zouari.');
    expect(text('review-paid-months')).toBe(
      'Mois suivants déjà payés ou couverts : janvier (280,000), février (280,000). 560,000 DT',
    );
    expect(screen.getByRole('button', { name: /^Garder : Yassine/ })).toBeInTheDocument();
    unmount();
    const moved = view(review({ movedAway: true, createdBy: null }));
    expect(text('review-item')).toContain('Changé d’établissement le 18 décembre 2026.');
    moved.unmount();
    const service = view(review({ type: 'PAID_AFTER_SUBSCRIPTION_END' }));
    expect(text('review-item')).toContain('Abonnement arrêté le');
    service.unmount();
    view(review({ type: 'PAID_AFTER_LEVEL_CHANGE' }), 'ar');
    expect(text('review-item')).toContain('غيّر المستوى');
  });

  it('says at the end what does not change; a stale decision loads the list again', async () => {
    const { action } = view(review());
    expect(text('review-paid-help')).toMatch(
      /devient un avoir\. Les autres points \(remises, montants dus\) ne changent pas\.$/,
    );
    action.mockResolvedValueOnce({ ok: false, code: 'resource.conflict' } as never);
    await userEvent.click(screen.getByTestId('review-keep'));
    await waitFor(() => expect(nav.refresh).toHaveBeenCalledTimes(1));
  });

  it('after a rejected cheque the month is due again, and still to decide', () => {
    view(review({ installments: [installment('2027-01')] }));
    expect(screen.queryByTestId('review-paid-months')).not.toBeInTheDocument();
    expect(text('review-paid-left')).toBe('Reste à payer : janvier (280,000).');
    expect(screen.getByTestId('review-act')).toHaveTextContent('Libérer');
  });

  it('releases after the effect was shown', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string, init: RequestInit) => {
        asked.push({ path, ...JSON.parse(String(init.body)) });
        return Response.json({
          balanceBefore: BALANCE,
          balanceAfter: RELEASED,
          creditToOtherFamily: '12.500',
          dueAgain: [],
          pays: [],
          blockedBy: null,
        });
      }),
    );
    const user = userEvent.setup();
    const { action } = view(review());
    await user.click(screen.getByTestId('review-act'));
    expect(screen.getByTestId('release-review-save')).toBeDisabled();
    await waitFor(() => expect(text('effect-credit')).toBe('0,000 → 280,000'));
    expect(text('credit-other-family')).toContain('12,500 DT');
    expect(asked[0]).toEqual({
      path: '/bff/payment-effects',
      establishmentId: 'e1',
      request: { action: 'RELEASE_REVIEW', feeReviewId: 'r1' },
    });
    await user.click(screen.getByTestId('release-review-save'));
    expect(action).toHaveBeenCalledWith(
      expect.objectContaining({ decision: 'END', version: 2, fromMonth: undefined }),
    );
    // The answer of the action already holds the new list: no second load.
    await screen.findByTestId('review-done');
    expect(nav.refresh).not.toHaveBeenCalled();
  });
});

describe('price change (8d, AC-29)', () => {
  it('gives the number of paid installments kept', () => {
    renderWithIntl(
      <EffectBox
        state={{
          status: 'ready',
          effect: { students: 4, difference: '40.000', correctedKept: 0, paidKept: 3 },
          failure: null,
          retry: vi.fn(),
        }}
      />,
    );
    expect(text('effect-paid-kept')).toBe('3');
    expect(screen.getByTestId('change-effect')).toHaveTextContent(
      'Échéances déjà payées ou couvertes, gardées',
    );
  });
});
