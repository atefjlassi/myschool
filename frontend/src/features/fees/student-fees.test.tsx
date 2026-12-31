import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { choose, openChoices } from '../../../test/choose';
import { renderWithIntl } from '../../../test/intl';
import { CancelEffect, LevelEffect, MoveEffect, NO_LEVEL_FEES } from './components/DialogEffects';
import { FamilyFeesCard } from './components/FamilyFeesCard';
import { FamilyMoneySide } from './components/FamilyMoneySide';
import { FeeReviewsView } from './components/FeeReviewsView';
import { LevelPricesBox } from './components/LevelPrices';
import { ServicesView, type ServicesPageData } from './components/ServicesView';
import { StudentFeesView } from './components/StudentFeesView';
import { monthsOf } from './plan';
import { addMonths, groupByMonth, overlaps, pickMonth, priceAt } from './student';
import type { FamilyFeesData, StudentFeesData } from './student-data';
import type { Fee, FeePlan, FeeReview, Installment, StudentFeeEffect, StudentFees } from './types';

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => nav,
  Link: ({ prefetch, ...props }: React.ComponentProps<'a'> & { prefetch?: boolean }) => {
    void prefetch;
    return <a {...props} />;
  },
}));
vi.mock('@/lib/dates', async (original) => ({
  ...(await original<typeof import('@/lib/dates')>()),
  todayInTunis: () => '2026-12-23',
}));

const TODAY = '2026-12-23';
const MONTHS = monthsOf({ startDate: '2026-09-15', endDate: '2027-06-30' });
const REF = { establishmentId: 'e1', academicYearId: 'y1' };

const fee = (over: Partial<Fee>): Fee => ({
  id: 'tui',
  kind: 'TUITION',
  nameFr: 'Scolarité',
  nameAr: 'معلوم الدراسة',
  rhythm: 'MONTH',
  periods: [],
  prices: [{ offeredLevelId: 'l7', amount: '280.000', fromMonth: '2026-09', current: true }],
  stoppedFrom: null,
  deletable: false,
  ...over,
});
const PLAN: FeePlan = {
  id: 'p1',
  version: 1,
  ...REF,
  status: 'ACTIVE',
  billingStartMonth: '2026-09',
  dueDay: 5,
  activatedAt: null,
  closed: false,
  canEdit: true,
  fees: [
    fee({}),
    fee({ id: 'reg', kind: 'REGISTRATION', nameFr: "Frais d'inscription", rhythm: 'ONCE' }),
    fee({ id: 'can', kind: 'SERVICE', nameFr: 'Cantine', schoolServiceId: 's1' }),
  ],
  discountRules: {
    sibling: [{ childRank: 2, rate: '10' }],
    staff: { rate: '20' },
    siblingFeeIds: ['tui'],
    staffFeeIds: ['tui'],
    upcoming: [],
  },
};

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
  discount: { type: 'SIBLING', rate: '10', amount: '28.000' },
  amount: '252.000',
  corrections: [],
  allowedActions: ['CORRECT'],
  ...over,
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
const FEES: StudentFees = {
  version: 3,
  student: STUDENT,
  academicYearId: 'y1',
  academicYearLabel: '2026-2027',
  establishment: { id: 'e1', nameFr: 'Collège', nameAr: 'المدرسة' },
  state: 'CHARGED',
  firstMonth: '2026-09',
  total: '1158.000',
  installments: [
    installment('ONCE', {
      feeId: 'reg',
      feeNameFr: "Frais d'inscription",
      dueDate: '2026-09-15',
      discount: null,
      listAmount: '150.000',
      amount: '150.000',
    }),
    installment('2026-09'),
    installment('2026-11'),
    installment('2026-12'),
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
  discounts: [
    { id: 'd1', version: 0, type: 'SIBLING', childRank: 2, rate: '10', fromMonth: '2026-09' },
  ],
  canManage: true,
};
type View = NonNullable<StudentFeesData['view']>;
const data = (fees: Partial<StudentFees> = {}, view: Partial<View> = {}): StudentFeesData => ({
  failed: false,
  choices: [{ id: 'en1', year: '2026-2027', establishment: 'Collège' }],
  chosenId: 'en1',
  view: {
    fees: { ...FEES, ...fees },
    plan: PLAN,
    services: [{ id: 's1', nameFr: 'Cantine', nameAr: 'المطعم', active: true }],
    months: MONTHS,
    levelId: 'l7',
    canSubscribe: true,
    canManage: true,
    canCorrect: true,
    children: [],
    ...view,
  },
});

const EFFECT: StudentFeeEffect = {
  totalBefore: '1158.000',
  totalAfter: '1128.000',
  difference: '-30.000',
  staysDue: '600.000',
  cancelled: '558.000',
  periodAmountBefore: '252.000',
  periodAmountAfter: '270.000',
  firstPeriodStart: '2027-01-01',
  onceFees: [],
  subscriptionsEnded: 1,
  priceMissing: false,
  correctedKept: 0,
  dueKept: 0,
  blockedBy: null,
};
const asked: Array<Record<string, unknown>> = [];
/** Answers `/bff/fee-effects`; `null` = the server fails. */
function answer(effect: Partial<StudentFeeEffect> | null) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_path: string, init: RequestInit) => {
      asked.push(JSON.parse(String(init.body)).request);
      return effect
        ? new Response(JSON.stringify({ effect: { ...EFFECT, ...effect } }))
        : new Response('{}', { status: 500 });
    }),
  );
}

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
const show = (value: StudentFeesData, locale: 'fr' | 'ar' = 'fr') =>
  renderWithIntl(
    <StudentFeesView
      tenantId="t1"
      student={{ id: 'u1', name: 'Yassine Ben Salah', familyId: 'f1' }}
      data={value}
      today={TODAY}
      actions={actions}
    />,
    locale,
  );

beforeEach(() => {
  vi.clearAllMocks();
  asked.length = 0;
  answer({});
});

describe('month helpers', () => {
  it('groups by month, with one due date or none, and exact totals', () => {
    const groups = groupByMonth(FEES.installments);
    expect(groups.map((g) => [g.month, g.total, g.dueDate])).toEqual([
      ['2026-09', '402.000', null],
      ['2026-11', '252.000', '2026-11-05'],
      ['2026-12', '252.000', '2026-12-05'],
      ['2027-01', '252.000', '2027-01-05'],
    ]);
  });

  it('counts months across the year, picks and compares them', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2027-01', -1)).toBe('2026-12');
    expect(pickMonth(MONTHS, '2027-01')).toBe('2027-01');
    expect(pickMonth(MONTHS, '2027-09')).toBe('2027-06');
    expect(overlaps({ from: '2026-09', to: '2026-12' }, { from: '2027-01' })).toBe(false);
    expect(overlaps({ from: '2026-09' }, { from: '2027-01', to: '2027-02' })).toBe(true);
  });

  it('gives the price that runs in a month', () => {
    const twice = fee({
      prices: [
        { offeredLevelId: 'l7', amount: '280.000', fromMonth: '2026-09', current: true },
        { offeredLevelId: 'l7', amount: '300.000', fromMonth: '2027-03', current: false },
      ],
    });
    expect(priceAt(twice, 'l7', '2027-02')).toBe('280.000');
    expect(priceAt(twice, 'l7', '2027-03')).toBe('300.000');
    expect(priceAt(twice, 'l8', '2027-03')).toBeNull();
  });
});

describe('tab Frais (AC-16)', () => {
  it('draws the year without a gap and opens the oldest late month', () => {
    show(data());
    const boxes = within(screen.getByTestId('year-strip')).getAllByRole('listitem');
    expect(boxes.map((b) => b.firstElementChild?.getAttribute('data-label'))).toEqual([
      'LATE',
      null,
      'LATE',
      'LATE',
      'UPCOMING',
    ]);
    expect(boxes[3]).toHaveAttribute('aria-current', 'date');
    expect(screen.getByTestId('fees-month-row')).toHaveAttribute('data-month', '2026-09');
    expect(screen.getByTestId('fees-month-row')).toHaveTextContent(
      '280,000 − 10 % (Remise fratrie)',
    );
  });

  it('is in Arabic, right to left, with amounts left to right', () => {
    show(data(), 'ar');
    expect(screen.getByTestId('root')).toHaveAttribute('dir', 'rtl');
    expect(screen.getByTestId('fees-installments')).toHaveTextContent('الأقساط');
    expect(screen.getByTestId('fees-total').querySelector('bdi')).toHaveAttribute('dir', 'ltr');
  });

  it('shows the first amount of a corrected installment and why', () => {
    const corrections = [
      {
        before: '200.000',
        after: '100.000',
        reason: 'Deuxième',
        correctedAt: '2026-12-20T10:00:00Z',
        correctedBy: 'Nadia',
      },
      {
        before: '252.000',
        after: '200.000',
        reason: 'Première',
        correctedAt: '2026-12-10T10:00:00Z',
      },
    ];
    show(data({ installments: [installment('2026-12', { corrections, amount: '100.000' })] }));
    const line = screen.getByTestId('installment');
    expect(line).toHaveTextContent(/avant \u2066?252,000/);
    expect(line).toHaveTextContent('Motif : Deuxième · Nadia');
  });

  it('shows no action to a reader', () => {
    show(data({ canManage: false }, { canManage: false, canCorrect: false, canSubscribe: false }));
    for (const id of [
      'subscription-add',
      'subscription-end',
      'discount-give',
      'discount-end',
      'first-month-edit',
      'installment-correct',
    ])
      expect(screen.queryByTestId(id)).not.toBeInTheDocument();
  });

  it('says why there is nothing: plan not active, price missing, not enrolled, failure', () => {
    const { unmount } = show(data({ state: 'PLAN_NOT_ACTIVE', installments: [], discounts: [] }));
    expect(screen.getByTestId('fees-draft')).toBeInTheDocument();
    expect(screen.getByTestId('subscription-add')).toBeInTheDocument(); // AC-20
    expect(screen.queryByTestId('fees-installments')).not.toBeInTheDocument();
    unmount();
    const missing = show(data({ state: 'PRICE_MISSING', installments: [] }));
    expect(screen.getByTestId('fees-price-missing')).toHaveTextContent('Tarif manquant.');
    expect(screen.getByTestId('fees-installments')).toHaveTextContent('Aucune échéance.');
    missing.unmount();
    const none = show({ failed: false, choices: [], chosenId: null, view: null });
    expect(screen.getByTestId('fees-not-enrolled')).toBeInTheDocument();
    none.unmount();
    show({ failed: true, choices: [], chosenId: null, view: null });
    expect(screen.getByTestId('fees-error')).toBeInTheDocument();
  });

  it('after a departure: what was kept, no new discount', () => {
    show(data({ state: 'ENDED' }, { canSubscribe: false }));
    expect(screen.getByTestId('fees-ended')).toBeInTheDocument();
    expect(screen.queryByTestId('discount-give')).not.toBeInTheDocument();
    // Still owed: it can be corrected (rule 8).
    expect(screen.getAllByTestId('installment-correct').length).toBeGreaterThan(0);
  });
});

describe('opening balance of a student (F-110 AC-6)', () => {
  const plain = (el: HTMLElement) =>
    (el.textContent ?? '').replace(/[\u2066-\u2069]/g, '').replace(/[\u00a0\u202f]/g, ' ');

  it('a debt from before is late and left to pay, beside the amounts of the year', () => {
    const { unmount } = show(data({ left: '1158.000' }));
    const before = plain(screen.getByTestId('fees-balance'));
    expect(screen.queryByTestId('opening-balance')).toBeNull();
    unmount();
    show(
      data({
        left: '1158.000',
        openingBalance: {
          kind: 'OWED',
          amount: '560.000',
          left: '560.000',
          dueDate: '2026-08-31',
          label: 'LATE',
          recordedAt: '2026-09-01T09:00:00Z',
          recordedBy: { userId: 'u9', displayName: 'Salma B.' },
        },
      }),
    );
    expect(before).toContain('1 158,000');
    expect(plain(screen.getByTestId('fees-balance'))).toContain('1 718,000');
    expect(screen.getByTestId('opening-balance')).toHaveAttribute('data-kind', 'OWED');
  });
});

describe('fee dialogs', () => {
  it('ends a subscription at the chosen month, once the effect is known', async () => {
    const user = userEvent.setup();
    show(data());
    await user.click(screen.getByTestId('subscription-end'));
    await waitFor(() => expect(screen.getByTestId('effect-removed')).toBeInTheDocument());
    await choose(screen.getByTestId('sub-last'), '2027-02');
    await waitFor(() => expect(screen.getByTestId('end-subscription-save')).toBeEnabled());
    expect(asked.at(-1)).toEqual({
      action: 'END_SUBSCRIPTION',
      subscriptionId: 'sub1',
      toMonth: '2027-02',
    });
    await user.click(screen.getByTestId('end-subscription-save'));
    expect(actions.endSubscription).toHaveBeenCalledWith({
      tenantId: 't1',
      establishmentId: 'e1',
      subscriptionId: 'sub1',
      version: 0,
      lastMonth: '2027-02',
    });
    expect(await screen.findByTestId('done-status')).toHaveTextContent('Enregistré.');
  });

  it('shows a refusal instead of the amounts, and blocks the button', async () => {
    answer({ blockedBy: 'service.notPriced' });
    const user = userEvent.setup();
    show(data({ subscriptions: [] }));
    await user.click(screen.getByTestId('subscription-add'));
    expect(await screen.findByTestId('fee-effect-blocked')).toHaveTextContent('pas de prix');
    expect(screen.getByTestId('add-subscription-save')).toBeDisabled();
  });

  it('has nothing to add when the student has every service', async () => {
    const user = userEvent.setup();
    show(data());
    await user.click(screen.getByTestId('subscription-add'));
    expect(screen.getByTestId('sub-none')).toBeInTheDocument();
    expect(screen.queryByTestId('add-subscription-save')).not.toBeInTheDocument();
  });

  it('a failed calculation can be asked again', async () => {
    answer(null);
    const user = userEvent.setup();
    show(data());
    await user.click(screen.getByTestId('first-month-edit'));
    await choose(screen.getByTestId('first-month-from'), '2026-11');
    const retry = await screen.findByRole('button', { name: 'Réessayer' });
    expect(screen.getByTestId('first-month-save')).toBeDisabled();
    answer({});
    await user.click(retry);
    await waitFor(() => expect(screen.getByTestId('first-month-save')).toBeEnabled());
  });

  it('gives a discount in dinars to the student and a brother, each with their own fee', async () => {
    const user = userEvent.setup();
    const child = {
      studentId: 'u2',
      establishmentId: 'e2',
      academicYearId: 'y2',
      name: 'Meriem',
      fees: { tui: { id: 'tui2', rhythm: 'TERM' as const } },
    };
    show(data({}, { children: [child] }));
    await user.click(screen.getByTestId('discount-give'));
    await choose(screen.getByTestId('discount-unit'), 'AMOUNT');
    await user.type(screen.getByTestId('discount-value'), '50,5');
    await user.click(screen.getByTestId('discount-sibling'));
    await user.type(screen.getByTestId('discount-reason'), 'Accord');
    // Their school bills per term.
    expect(await screen.findByTestId('child-effect')).toHaveTextContent(
      'Effet sur les frais : Meriem',
    );
    await waitFor(() =>
      expect(screen.getByTestId('child-effect')).toHaveTextContent('Scolarité, par trimestre'),
    );
    await waitFor(() => expect(screen.getByTestId('individual-discount-save')).toBeEnabled());
    await user.click(screen.getByTestId('individual-discount-save'));
    expect(actions.giveDiscount).toHaveBeenCalledWith({
      tenantId: 't1',
      familyId: 'f1',
      children: [
        { studentId: 'u1', academicYearId: 'y1', feeId: 'tui' },
        { studentId: 'u2', academicYearId: 'y2', feeId: 'tui2' },
      ],
      value: { amount: '50.500' },
      fromMonth: '2027-01',
      toMonth: null,
      reason: 'Accord',
    });
  });

  it('the button waits for the brother too: his school refuses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_path: string, init: RequestInit) => {
        const { studentId } = JSON.parse(String(init.body));
        const blockedBy = studentId === 'u2' ? 'studentDiscount.overlap' : null;
        return new Response(JSON.stringify({ effect: { ...EFFECT, blockedBy } }));
      }),
    );
    const user = userEvent.setup();
    const child = {
      studentId: 'u2',
      establishmentId: 'e2',
      academicYearId: 'y2',
      name: 'Meriem',
      fees: { tui: { id: 'tui2', rhythm: 'MONTH' as const } },
    };
    show(data({}, { children: [child] }));
    await user.click(screen.getByTestId('discount-give'));
    await user.type(screen.getByTestId('discount-value'), '25');
    await waitFor(() => expect(screen.getByTestId('individual-discount-save')).toBeEnabled());
    await user.click(screen.getByTestId('discount-sibling'));
    expect(await screen.findByTestId('child-effect-blocked')).toBeInTheDocument();
    expect(screen.getByTestId('individual-discount-save')).toBeDisabled();
    await user.click(screen.getByTestId('discount-sibling'));
    await waitFor(() => expect(screen.getByTestId('individual-discount-save')).toBeEnabled());
  });

  it('a draft plan has no amount to wait for (AC-20)', async () => {
    answer(null);
    const user = userEvent.setup();
    show(data({ state: 'PLAN_NOT_ACTIVE', installments: [], discounts: [], subscriptions: [] }));
    await user.click(screen.getByTestId('subscription-add'));
    expect(screen.getByTestId('add-subscription-save')).toBeEnabled();
  });

  it('a discount ends the month before the first one without it', async () => {
    const user = userEvent.setup();
    show(data());
    await user.click(screen.getByTestId('discount-end'));
    await waitFor(() => expect(screen.getByTestId('end-discount-save')).toBeEnabled());
    expect(asked.at(-1)).toMatchObject({ action: 'END_DISCOUNT', toMonth: '2026-12' });
    await user.click(screen.getByTestId('end-discount-save'));
    expect(actions.endDiscount).toHaveBeenCalledWith(
      expect.objectContaining({ lastMonth: '2026-12' }),
    );
  });

  it('a correction needs an amount and a reason; 0 is allowed', async () => {
    const user = userEvent.setup();
    show(data({ installments: [installment('2026-12')] }));
    await user.click(screen.getByTestId('installment-correct'));
    await user.clear(screen.getByTestId('correct-amount'));
    await user.type(screen.getByTestId('correct-amount'), 'abc');
    await user.click(screen.getByTestId('correct-installment-save'));
    expect(screen.getByTestId('correct-amount')).toHaveFocus();
    await user.clear(screen.getByTestId('correct-amount'));
    await user.type(screen.getByTestId('correct-amount'), '0');
    await waitFor(() => expect(screen.getByTestId('correct-installment-save')).toBeEnabled());
    await user.click(screen.getByTestId('correct-installment-save'));
    expect(actions.correct).not.toHaveBeenCalled();
    await user.type(screen.getByTestId('correct-reason'), 'Geste');
    await user.click(screen.getByTestId('correct-installment-save'));
    expect(actions.correct).toHaveBeenCalledWith(
      expect.objectContaining({ amount: '0.000', reason: 'Geste' }),
    );
  });
});

describe('family page (AC-16, AC-27, AC-42)', () => {
  const family: FamilyFeesData = {
    canManage: true,
    strips: {},
    months: MONTHS,
    plans: [{ establishment: 'Collège', plan: PLAN }],
    fees: {
      staffMark: null,
      complete: false,
      canManage: true,
      total: '2670.000',
      children: [
        {
          ...STUDENT,
          inScope: true,
          status: 'ACTIVE',
          establishment: FEES.establishment,
          academicYearId: 'y1',
          state: 'CHARGED',
          total: '2670.000',
          discount: { type: 'SIBLING', rate: '10', amount: '28.000' },
        },
        {
          lastNameFr: 'Ben Salah',
          firstNameFr: 'Amine',
          inScope: false,
          establishment: { id: 'e2', nameFr: 'Lycée' },
        },
      ],
    },
  };
  const card = (value: FamilyFeesData | null, mark = vi.fn(ok), unmark = vi.fn(ok)) => {
    renderWithIntl(
      <>
        <FamilyFeesCard tenantId="t1" data={value} />
        {value && (
          <FamilyMoneySide tenantId="t1" familyId="f1" data={value} actions={{ mark, unmark }} />
        )}
      </>,
    );
    return { mark, unmark };
  };

  it('gives no amount for a child of another establishment', () => {
    card(family);
    const [mine, other] = screen.getAllByTestId('family-fee-child');
    expect(mine).toHaveTextContent('Remise fratrie 10 %');
    expect(mine).toHaveTextContent('2 670,000');
    expect(other).toHaveTextContent('Autre établissement');
    expect(other.textContent).not.toMatch(/\d,\d{3}/);
    expect(screen.getByTestId('family-fees')).toHaveTextContent(
      'Reste à payer, votre établissement',
    );
  });

  it('adds what is still due to the school a child left (AC-35)', () => {
    const [mine] = family.fees.children;
    const formerSchools = [
      {
        establishment: { id: 'e9', nameFr: 'École Ariana' },
        academicYearId: 'y9',
        total: '1270.000',
      },
    ];
    card({ ...family, fees: { ...family.fees, children: [{ ...mine, formerSchools }] } });
    const line = screen.getByTestId('family-fee-former');
    expect(line).toHaveTextContent('Encore dû à École Ariana');
    expect(line).toHaveTextContent('1 270,000');
    expect(within(line).getByRole('link')).toHaveAttribute('href', '/student-fees/e9/y9/u1');
  });

  it('marks the family from a month, with the discount of the plan', async () => {
    const user = userEvent.setup();
    const { mark } = card(family);
    await user.click(screen.getByTestId('staff-mark-open'));
    expect(screen.getByTestId('staff-rules')).toHaveTextContent('Collège · Scolarité20 %');
    await user.click(screen.getByTestId('staff-dialog-save'));
    expect(mark).toHaveBeenCalledWith({ tenantId: 't1', familyId: 'f1', fromMonth: '2027-01' });
  });

  it('shows no button to a reader, and an error when it failed to load', () => {
    card({ ...family, canManage: false });
    expect(screen.queryByTestId('staff-mark-open')).not.toBeInTheDocument();
    card(null);
    expect(screen.getByRole('alert')).toHaveTextContent('Impossible de charger les frais');
  });
});

describe('services page (AC-22)', () => {
  const sub = (id: string, over = {}) => ({ ...FEES.subscriptions[0], id, ...over });
  const page = (over: Partial<ServicesPageData> = {}): ServicesPageData => ({
    services: [{ id: 's1', nameFr: 'Cantine', nameAr: 'المطعم', active: true }],
    service: { id: 's1', nameFr: 'Cantine', nameAr: 'المطعم', active: true },
    plan: PLAN,
    levels: [
      {
        level: {
          id: 'l7',
          catalogLevelId: 'c7',
          labelFr: '7ème année',
          labelAr: 'السابعة',
          shortCode: '7B',
        },
        classes: [],
        withoutClassCount: 0,
      },
    ],
    months: MONTHS,
    isCurrentYear: true,
    canSubscribe: true,
    canManage: false,
    subscriptions: [
      sub('a'),
      sub('b', {
        student: {
          ...STUDENT,
          id: 'u2',
          lastNameFr: 'Trabelsi',
          firstNameFr: 'Aya',
          className: '8B1',
        },
        toMonth: '2026-11',
        current: false,
        canEnd: false,
      }),
    ],
    ...over,
  });
  const view = (value: ServicesPageData | null, subscribe = vi.fn()) => {
    renderWithIntl(
      <ServicesView
        tenantId="t1"
        planRef={REF}
        data={value}
        actions={{ subscribe, end: vi.fn(), cancel: vi.fn() }}
      />,
    );
    return subscribe;
  };

  it('counts this month, searches without accents, filters by class', async () => {
    const user = userEvent.setup();
    view(page());
    expect(screen.getByTestId('service-summary')).toHaveTextContent('1 élève ce mois');
    expect(screen.getAllByTestId('subscriber')).toHaveLength(2);
    expect(screen.getAllByTestId('subscriber-end')).toHaveLength(1);
    await user.type(screen.getByTestId('service-search'), 'TRABÉ');
    expect(screen.getAllByTestId('subscriber')).toHaveLength(1);
    await choose(screen.getByTestId('service-class'), '7B2');
    expect(screen.getByTestId('service-no-match')).toBeInTheDocument();
  });

  it('names the students the server refused; nobody was added', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              total: 2,
              students: [
                STUDENT,
                { ...STUDENT, id: 'u3', lastNameFr: 'Hamdi', firstNameFr: 'Sarra' },
              ],
            }),
          ),
      ),
    );
    const subscribe = vi.fn(async () => ({
      ok: false as const,
      code: 'service.notPriced',
      fieldErrors: { 'studentIds[0]': 'service.notPriced' },
    }));
    const user = userEvent.setup();
    view(page(), subscribe);
    await user.click(screen.getByTestId('service-add-students'));
    // Yassine is subscribed already: not offered.
    expect(await screen.findAllByTestId('many-candidate')).toHaveLength(1);
    await user.click(screen.getByTestId('many-candidate'));
    await user.click(screen.getByTestId('subscribe-many-save'));
    expect(subscribe).toHaveBeenCalledWith(
      expect.objectContaining({ studentIds: ['u3'], toMonth: null }),
    );
    expect(await screen.findByTestId('many-refused')).toHaveTextContent('Hamdi Sarra');
    expect(screen.getByTestId('many-refused')).toHaveTextContent('Pas de prix pour le niveau');
  });

  it('empty states', () => {
    view(page({ subscriptions: [] }));
    expect(screen.getByTestId('service-empty')).toBeInTheDocument();
    view(null);
    expect(screen.getByTestId('services-no-year')).toBeInTheDocument();
    view(page({ service: null, services: [] }));
    expect(screen.getByTestId('services-none')).toBeInTheDocument();
  });
});

describe('"À vérifier" (AC-30, rule 4)', () => {
  const review = (over: Partial<FeeReview>): FeeReview => ({
    id: 'r1',
    version: 2,
    type: 'SIBLING_LEFT',
    status: 'OPEN',
    student: STUDENT,
    establishment: FEES.establishment,
    academicYearId: 'y1',
    createdAt: '2026-12-20T10:00:00Z',
    installments: [],
    ...over,
  });
  const view = (items: FeeReview[] | null, action = vi.fn(), readOnly = false) => {
    renderWithIntl(
      <FeeReviewsView
        tenantId="t1"
        reviews={
          items && {
            content: items,
            page: { number: 0, size: 25, totalElements: items.length, totalPages: 1 },
          }
        }
        months={{ y1: MONTHS }}
        showEstablishment={false}
        readOnly={readOnly}
        action={action}
      />,
    );
    return action;
  };

  it('KEEP can be undone with the version the server gave back', async () => {
    const user = userEvent.setup();
    const action = view(
      [review({})],
      vi.fn(async () => ({ ok: true as const, version: 3 })),
    );
    await user.click(screen.getByTestId('review-keep'));
    expect(action).toHaveBeenLastCalledWith(
      expect.objectContaining({ decision: 'KEEP', version: 2 }),
    );
    await user.click(await screen.findByTestId('review-undo'));
    expect(action).toHaveBeenLastCalledWith(
      expect.objectContaining({ decision: 'REOPEN', version: 3 }),
    );
  });

  it('a mark of another school is given from its month (APPLY)', async () => {
    const user = userEvent.setup();
    const action = view(
      [review({ type: 'STAFF_MARK_ADDED', eventDate: '2027-02-01' })],
      vi.fn(async () => ({ ok: true as const, version: 3 })),
    );
    expect(screen.getByTestId('review-act')).toHaveTextContent('Donner la remise');
    await user.click(screen.getByTestId('review-act'));
    await user.click(screen.getByTestId('apply-staff-save'));
    expect(action).toHaveBeenCalledWith(
      expect.objectContaining({ decision: 'APPLY', fromMonth: '2027-02' }),
    );
  });

  it('lists the past amounts before cancelling them; END has no month', async () => {
    const user = userEvent.setup();
    const action = view(
      [
        review({
          type: 'DUE_AFTER_DEPARTURE',
          eventDate: '2026-10-12',
          installments: [installment('2026-11'), installment('2026-12')],
        }),
      ],
      vi.fn(async () => ({ ok: true as const, version: 3 })),
    );
    await user.click(screen.getByTestId('review-act'));
    expect(screen.getByTestId('due-total')).toHaveTextContent('504,000');
    await user.click(screen.getByTestId('end-due-save'));
    expect(action).toHaveBeenCalledWith(
      expect.objectContaining({ decision: 'END', fromMonth: undefined }),
    );
  });

  it('says when somebody else decided, when there is nothing, and who may come here', async () => {
    const user = userEvent.setup();
    view(
      [review({})],
      vi.fn(async () => ({ ok: false as const, code: 'feeReview.decided' })),
    );
    await user.click(screen.getByTestId('review-keep'));
    expect(await screen.findByTestId('review-error')).toHaveTextContent('a déjà décidé');
    view([]);
    expect(screen.getByTestId('reviews-empty')).toBeInTheDocument();
    view(null);
    expect(screen.getByTestId('reviews-restricted')).toBeInTheDocument();
  });

  it('a suspended organization reads only', () => {
    view([review({})], vi.fn(), true);
    expect(screen.queryByTestId('review-keep')).not.toBeInTheDocument();
  });
});

describe('effect in the dialogs of the student', () => {
  const running = { ...REF, studentId: 'u1', laterYears: [] };

  it('move: the registration fee of the new school is charged only when ticked (AC-35)', async () => {
    answer({ newEstablishmentPeriodAmount: '306.000', newEstablishmentRegistrationFee: '150.000' });
    const onCharge = vi.fn();
    const user = userEvent.setup();
    renderWithIntl(
      <MoveEffect
        running={running}
        target={{ establishmentId: 'e2', levelId: 'l1' }}
        chargeRegistration={false}
        onChargeRegistration={onCharge}
      />,
    );
    const box = await screen.findByTestId('charge-registration');
    expect(box).not.toBeChecked();
    expect(screen.getByTestId('effect-new')).toHaveTextContent('306,000');
    await user.click(box);
    expect(onCharge).toHaveBeenCalledWith(true);
  });

  const level = (plan: FeePlan, onChange = vi.fn(), over = {}) =>
    renderWithIntl(
      <LevelEffect
        feeRef={running}
        plan={plan}
        sameLevel={false}
        levelId="l8"
        date={TODAY}
        fromStart={false}
        months={MONTHS}
        value={NO_LEVEL_FEES}
        onChange={onChange}
        {...over}
      />,
    );

  it('level: month and fees charged once are for OWNER and DIRECTOR (AC-33, AC-34)', async () => {
    answer({
      onceFees: [{ feeId: 'exam', nameFr: "Frais d'examen", before: null, after: '40.000' }],
    });
    const onChange = vi.fn();
    const user = userEvent.setup();
    const { unmount } = level(PLAN, onChange);
    // The normal rule by default; any month can be asked, the last one too.
    expect(screen.getByTestId('cc-fees-from')).toHaveAttribute('data-value', '');
    await user.click(screen.getByTestId('cc-fees-from'));
    expect(await openChoices()).toHaveLength(11);
    await user.keyboard('{Escape}');
    await user.click(await screen.findByTestId('once-fee'));
    expect(onChange).toHaveBeenCalledWith({ fromMonth: null, onceFeeIds: ['exam'] });
    await choose(screen.getByTestId('cc-fees-from'), '2026-11');
    expect(onChange).toHaveBeenLastCalledWith({ fromMonth: '2026-11', onceFeeIds: [] });
    unmount();
    level({ ...PLAN, canEdit: false });
    expect(await screen.findByTestId('effect-difference')).toBeInTheDocument();
    expect(screen.queryByTestId('once-fee')).not.toBeInTheDocument();
    expect(screen.queryByTestId('cc-fees-from')).not.toBeInTheDocument();
  });

  it('level: a ticked fee is in the amounts, and stays on the screen meanwhile', async () => {
    answer({
      onceFees: [{ feeId: 'exam', nameFr: "Frais d'examen", before: null, after: '40.000' }],
    });
    const user = userEvent.setup();
    const Dialog = () => {
      const [value, setValue] = useState(NO_LEVEL_FEES);
      return (
        <LevelEffect
          feeRef={running}
          plan={PLAN}
          sameLevel={false}
          levelId="l8"
          date={TODAY}
          fromStart={false}
          months={MONTHS}
          value={value}
          onChange={setValue}
        />
      );
    };
    renderWithIntl(<Dialog />);
    await user.click(await screen.findByTestId('once-fee'));
    expect(screen.getByTestId('once-fee')).toBeChecked();
    await waitFor(() => expect(asked.at(-1)).toMatchObject({ onceFeeIds: ['exam'] }));
  });

  it('level: the same one changes nothing and asks nothing; a level without price is said', async () => {
    const { unmount } = level(PLAN, vi.fn(), { sameLevel: true });
    expect(screen.getByTestId('effect-same-level')).toBeInTheDocument();
    expect(asked).toHaveLength(0);
    unmount();
    answer({ priceMissing: true });
    level(PLAN);
    expect(await screen.findByTestId('effect-level-missing')).toHaveTextContent('Tarif manquant');
  });

  it('cancel: refused with what to do (AC-39)', () => {
    const state = { status: 'ready' as const, retry: vi.fn(), ok: false };
    renderWithIntl(
      <CancelEffect
        state={{ ...state, effect: { ...EFFECT, blockedBy: 'installment.alreadyDue' } }}
      />,
    );
    expect(screen.getByTestId('cancel-blocked')).toHaveTextContent('Demandez au directeur');
  });
});

describe('registration: price of the level (AC-12, AC-15)', () => {
  const box = (plan: FeePlan | null, levelId = 'l7', locale: 'fr' | 'ar' = 'fr') =>
    renderWithIntl(<LevelPricesBox plan={plan} levelId={levelId} yearStart="2026-09-15" />, locale);

  it('lists the automatic fees, never a service', () => {
    box(PLAN);
    const prices = screen.getByTestId('level-prices');
    expect(prices).toHaveTextContent('Scolarité, par mois, à partir de décembre');
    expect(prices).toHaveTextContent("Frais d'inscription, une fois");
    expect(prices).not.toHaveTextContent('Cantine');
  });

  it('never stops the registration: draft, no plan, missing price', () => {
    box({ ...PLAN, status: 'DRAFT' });
    box(null, 'l7', 'ar');
    expect(screen.getAllByTestId('level-draft')).toHaveLength(2);
    box(PLAN, 'l9');
    expect(screen.getByTestId('level-missing')).toHaveTextContent('L’inscription est possible.');
  });
});
