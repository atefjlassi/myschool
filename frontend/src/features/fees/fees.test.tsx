import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { choose } from '../../../test/choose';
import { renderWithIntl } from '../../../test/intl';
import { ActivationDone, ActivationView } from './components/ActivationView';
import { type FeePlanActions, FeePlanView } from './components/FeePlanView';
import { changeMonths, levelPrice, monthName, monthsOf, parseRate, rulesAt } from './plan';
import type { ActivationPreview, Fee, FeePlan, PlanLevel } from './types';

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => nav,
  Link: ({ prefetch, ...props }: React.ComponentProps<'a'> & { prefetch?: boolean }) => {
    void prefetch;
    return <a {...props} />;
  },
}));

const YEAR = { startDate: '2026-09-15', endDate: '2027-06-30' };
const MONTHS = monthsOf(YEAR);
const REF = { tenantId: 't1', establishmentId: 'e1', academicYearId: 'y1' };
const LEVELS: PlanLevel[] = [
  { id: 'l7', labelFr: '7ème année', labelAr: 'السنة السابعة', students: 47 },
  { id: 'l8', labelFr: '8ème année', labelAr: 'السنة الثامنة', students: 31 },
];
const price = (offeredLevelId: string, amount: string, fromMonth = '2026-09') => ({
  offeredLevelId,
  amount,
  fromMonth,
  current: true,
});
const TUITION: Fee = {
  id: 'f1',
  kind: 'TUITION',
  nameFr: 'Scolarité',
  nameAr: 'معلوم الدراسة',
  rhythm: 'MONTH',
  periods: MONTHS.map((key) => ({ key, startDate: `${key}-01`, endDate: `${key}-28` })),
  prices: [price('l7', '280.000')],
  stoppedFrom: null,
  deletable: false,
};
const plan = (over: Partial<FeePlan> = {}): FeePlan => ({
  id: 'p1',
  version: 4,
  establishmentId: 'e1',
  academicYearId: 'y1',
  status: 'DRAFT',
  billingStartMonth: '2026-09',
  dueDay: 5,
  activatedAt: null,
  closed: false,
  canEdit: true,
  fees: [TUITION],
  discountRules: { sibling: [], staff: null, siblingFeeIds: [], staffFeeIds: [], upcoming: [] },
  ...over,
});

const PLANNED_RULES: FeePlan['discountRules'] = {
  sibling: [{ childRank: 2, rate: '10' }],
  staff: null,
  siblingFeeIds: ['f1'],
  staffFeeIds: ['f1'],
  upcoming: [
    {
      fromMonth: '2027-03',
      sibling: [{ childRank: 2, rate: '15' }],
      siblingFeeIds: ['f1'],
      staffFeeIds: ['f1'],
    },
  ],
};
/** Level 8 pays 300 now and 330 from March. */
const PLANNED: Fee = {
  ...TUITION,
  prices: [price('l7', '280.000'), price('l8', '300.000'), price('l8', '330.000', '2027-03')],
};

const actions = {
  create: vi.fn(),
  updateDates: vi.fn(),
  saveFee: vi.fn(),
  deleteFee: vi.fn(),
  stopFee: vi.fn(),
  saveRules: vi.fn(),
  preview: vi.fn(),
};

function show(value: FeePlan | null, locale: 'fr' | 'ar' = 'fr', canEdit = true) {
  return renderWithIntl(
    <FeePlanView
      planRef={REF}
      plan={value}
      levels={LEVELS}
      months={MONTHS}
      terms={[]}
      services={[]}
      copySources={[]}
      canEdit={canEdit}
      actions={actions as unknown as FeePlanActions}
    />,
    locale,
  );
}

const plain = (el: HTMLElement) =>
  (el.textContent ?? '').replace(/[\u2066\u2069]/g, '').replace(/[\u00a0\u202f]/g, ' ');

beforeEach(() => {
  vi.clearAllMocks();
  for (const action of Object.values(actions)) action.mockResolvedValue({ ok: true });
});

describe('plan helpers', () => {
  it('lists the months of the school year', () => {
    expect(MONTHS).toHaveLength(10);
    expect([MONTHS[0], MONTHS.at(-1)]).toEqual(['2026-09', '2027-06']);
    expect(monthName('2027-01', 'fr')).toBe('janvier 2027');
    expect(monthName('2027-01', 'ar')).toMatch(/2027/);
  });

  it('proposes the next month for a change, never before the billing start', () => {
    expect(changeMonths(MONTHS, '2026-10', '2026-12-23')).toMatchObject({ proposed: '2027-01' });
    expect(changeMonths(MONTHS, '2026-10', '2026-12-23').options[0]).toBe('2026-10');
    expect(changeMonths(MONTHS, '2026-09', '2027-06-10').proposed).toBe('2027-06');
    expect(changeMonths(MONTHS, '2026-09', '2026-07-01').proposed).toBe('2026-09');
  });

  it('keeps the price that a new one replaced (AC-10)', () => {
    const fee = { ...TUITION, prices: [price('l7', '290.000', '2027-01'), price('l7', '280.000')] };
    expect(levelPrice(fee, 'l7')).toEqual({
      amount: '290.000',
      before: { amount: '280.000', until: '2027-01' },
    });
    expect(levelPrice(fee, 'l8')).toBeNull();
  });

  it('gives the discounts of a month, planned ones from their month only', () => {
    const value = plan({ discountRules: PLANNED_RULES });
    expect(rulesAt(value, null).sibling[0].rate).toBe('10');
    expect(rulesAt(value, '2027-01').sibling[0].rate).toBe('10');
    expect(rulesAt(value, '2027-03').sibling[0].rate).toBe('15');
  });

  it.each([
    ['10', '10'],
    ['12,5', '12.5'],
    ['100', '100'],
    ['100,5', null],
    ['-1', null],
    ['', null],
  ])('reads the rate %j as %j', (typed, value) => expect(parseRate(typed)).toBe(value));
});

describe('FeePlanView', () => {
  it.each(['fr', 'ar'] as const)('%s: prices, a missing tuition price, the draft notice', (l) => {
    show(plan(), l);
    const cells = screen.getAllByTestId('fee-price');
    expect(plain(cells[0])).toBe('280,000');
    expect(cells[0].querySelector('bdi')).toHaveAttribute('dir', 'ltr');
    expect(cells[1]).toHaveTextContent(l === 'fr' ? 'Manquant' : 'ناقص');
    expect(screen.getByTestId('fee-plan-draft')).toBeInTheDocument();
  });

  it('a reader changes nothing', () => {
    show(plan({ canEdit: false }), 'fr', false);
    expect(screen.queryByTestId('fee-edit')).toBeNull();
    expect(screen.queryByTestId('fee-add')).toBeNull();
    expect(screen.queryByTestId('fee-plan-review')).toBeNull();
  });

  it('a closed year is read-only and says why (AC-9)', () => {
    show(plan({ closed: true, canEdit: false, status: 'ACTIVE' }));
    expect(screen.getByTestId('fee-plan-closed')).toBeInTheDocument();
    expect(screen.getByTestId('fee-plan-status')).toHaveTextContent('Année terminée');
    expect(screen.queryByTestId('fee-edit')).toBeNull();
  });

  it('draft: saves typed prices as text amounts, empty = not for this level', async () => {
    const user = userEvent.setup();
    show(plan());
    await user.click(screen.getByTestId('fee-edit'));
    const [first, second] = screen.getAllByTestId('fee-price-input');
    expect(first).toHaveValue('280');
    await user.clear(first);
    await user.type(second, '300,5');
    await user.click(screen.getByTestId('fee-save'));
    await waitFor(() => expect(actions.saveFee).toHaveBeenCalled());
    expect(actions.saveFee.mock.calls[0][1]).toMatchObject({
      version: 4,
      feeId: 'f1',
      fromMonth: null,
      fee: { kind: 'TUITION', prices: [{ offeredLevelId: 'l8', amount: '300.500' }] },
    });
    expect(actions.preview).not.toHaveBeenCalled();
  });

  it('active: the effect must be seen before the change is confirmed (AC-10)', async () => {
    const user = userEvent.setup();
    actions.preview.mockResolvedValue({
      ok: true,
      effect: { students: 47, difference: '4230.000', correctedKept: 2, paidKept: 0 },
    });
    show(plan({ status: 'ACTIVE' }));
    await user.click(screen.getByTestId('fee-edit'));
    const [first] = screen.getAllByTestId('fee-price-input');
    // A level with a price keeps one (AC-11).
    await user.clear(first);
    expect(actions.preview).not.toHaveBeenCalled();
    // The month first: opening its list can take longer than the pause that asks for the effect.
    await choose(screen.getByTestId('fee-from'), '2027-02');
    await user.type(first, '290');
    expect(screen.getByTestId('fee-save')).toBeDisabled();
    await waitFor(() => expect(screen.getByTestId('effect-students')).toHaveTextContent('47'));
    expect(plain(screen.getByTestId('effect-difference'))).toBe('+4 230,000 DT');
    expect(screen.getByTestId('effect-corrected')).toHaveTextContent('2');
    // Typing asks once, when the user stops.
    expect(actions.preview).toHaveBeenCalledTimes(1);
    expect(actions.preview.mock.calls[0][1]).toMatchObject({ fromMonth: '2027-02', feeId: 'f1' });
    await user.click(screen.getByTestId('fee-save'));
    await waitFor(() => expect(actions.saveFee).toHaveBeenCalled());
    expect(actions.saveFee.mock.calls[0][1]).toMatchObject({ fromMonth: '2027-02' });
  });

  it('active: a new name alone needs no month and no effect', async () => {
    const user = userEvent.setup();
    show(plan({ status: 'ACTIVE' }));
    await user.click(screen.getByTestId('fee-edit'));
    await user.type(screen.getByTestId('fee-nameFr'), ' 2026');
    await user.click(screen.getByTestId('fee-save'));
    await waitFor(() => expect(actions.saveFee).toHaveBeenCalled());
    expect(actions.saveFee.mock.calls[0][1]).toMatchObject({
      fromMonth: null,
      fee: { nameFr: 'Scolarité 2026' },
    });
  });

  it('a price planned for another level stays planned (AC-10)', async () => {
    const user = userEvent.setup();
    actions.preview.mockResolvedValue({
      ok: true,
      effect: { students: 47, difference: '470.000', correctedKept: 0, paidKept: 0 },
    });
    show(plan({ status: 'ACTIVE', fees: [PLANNED] }));
    await user.click(screen.getByTestId('fee-edit'));
    const [first, second] = screen.getAllByTestId('fee-price-input');
    await choose(screen.getByTestId('fee-from'), '2027-01');
    expect(second).toHaveValue('300');
    expect(plain(screen.getByTestId('fee-price-planned'))).toBe('Prévu en mars : 330,000');
    await user.clear(first);
    await user.type(first, '290');
    await waitFor(() => expect(screen.getByTestId('fee-save')).toBeEnabled());
    await user.click(screen.getByTestId('fee-save'));
    // 300 runs in January: the server sees no change for this level.
    expect(actions.saveFee.mock.calls[0][1].fee.prices).toEqual([
      { offeredLevelId: 'l7', amount: '290.000' },
      { offeredLevelId: 'l8', amount: '300.000' },
    ]);
  });

  it('a fee with a planned price can be renamed', async () => {
    const user = userEvent.setup();
    show(plan({ status: 'ACTIVE', fees: [PLANNED] }));
    await user.click(screen.getByTestId('fee-edit'));
    await user.type(screen.getByTestId('fee-nameFr'), ' 2026');
    await user.click(screen.getByTestId('fee-save'));
    await waitFor(() => expect(actions.saveFee).toHaveBeenCalled());
    const sent = actions.saveFee.mock.calls[0][1];
    expect(sent.fromMonth).toBeNull();
    expect(sent.fee.prices[1]).toEqual({ offeredLevelId: 'l8', amount: '300.000' });
  });

  it('somebody else changed the plan: the effect is asked again before a second click', async () => {
    const user = userEvent.setup();
    actions.preview.mockResolvedValue({
      ok: true,
      effect: { students: 47, difference: '470.000', correctedKept: 0, paidKept: 0 },
    });
    actions.saveFee.mockResolvedValue({ ok: false, code: 'resource.conflict' });
    const view = (value: FeePlan) => (
      <FeePlanView
        planRef={REF}
        plan={value}
        levels={LEVELS}
        months={MONTHS}
        terms={[]}
        services={[]}
        copySources={[]}
        canEdit
        actions={actions as unknown as FeePlanActions}
      />
    );
    const Page = () => {
      const [value, setValue] = useState(plan({ status: 'ACTIVE' }));
      nav.refresh.mockImplementation(() => setValue(plan({ status: 'ACTIVE', version: 5 })));
      return view(value);
    };
    renderWithIntl(<Page />);
    await user.click(screen.getByTestId('fee-edit'));
    await user.clear(screen.getAllByTestId('fee-price-input')[0]);
    await user.type(screen.getAllByTestId('fee-price-input')[0], '290');
    await waitFor(() => expect(screen.getByTestId('fee-save')).toBeEnabled());
    const before = actions.preview.mock.calls.length;
    await user.click(screen.getByTestId('fee-save'));
    expect(await screen.findByTestId('fee-plan-error')).toBeInTheDocument();
    expect(screen.getByTestId('fee-save')).toBeDisabled();
    await waitFor(() => expect(actions.preview.mock.calls.length).toBe(before + 1));
    await waitFor(() => expect(screen.getByTestId('fee-save')).toBeEnabled());
    expect(screen.getAllByTestId('fee-price-input')[0]).toHaveValue('290');
  });

  it('discounts: what is not touched follows the month; a planned set is announced', async () => {
    const user = userEvent.setup();
    actions.preview.mockResolvedValue({
      ok: true,
      effect: { students: 5, difference: '-300.000', correctedKept: 0, paidKept: 0 },
    });
    show(plan({ status: 'ACTIVE', discountRules: PLANNED_RULES }));
    // The card says what runs today, then what is planned.
    const card = screen.getByTestId('discount-sibling');
    expect(plain(card)).toContain('2ème enfant10 %');
    expect(plain(within(card).getByTestId('discount-planned'))).toContain(
      'mars 2027 :2ème enfant15 %',
    );
    await user.click(screen.getByTestId('rules-edit-staff'));
    await choose(screen.getByTestId('rules-from'), '2027-01');
    // One window per discount (IMP-009): the other one is sent back as it is in January.
    expect(screen.getByTestId('rules-dialog')).toHaveTextContent('Remise personnel');
    expect(screen.queryByTestId('rule-rank2')).toBeNull();
    await user.type(screen.getByTestId('rule-staff'), '20');
    expect(screen.getByTestId('rules-replaced')).toHaveTextContent('mars 2027');
    await waitFor(() => expect(screen.getByTestId('rules-save')).toBeEnabled());
    await user.click(screen.getByTestId('rules-save'));
    expect(actions.saveRules.mock.calls[0][1]).toMatchObject({
      fromMonth: '2027-01',
      rules: { sibling: [{ rate: '10', childRank: 2 }], staff: { rate: '20' } },
    });
  });

  it('a wrong amount has its message next to it, gets the focus, and nothing is sent', async () => {
    const user = userEvent.setup();
    show(plan());
    await user.click(screen.getByTestId('fee-edit'));
    const [, second] = screen.getAllByTestId('fee-price-input');
    await user.type(second, '12abc');
    await user.click(screen.getByTestId('fee-save'));
    expect(second).toHaveFocus();
    expect(second).toHaveAccessibleDescription(/Un montant/);
    expect(actions.saveFee).not.toHaveBeenCalled();
  });

  it('closing with something typed asks first', async () => {
    const user = userEvent.setup();
    show(plan());
    await user.click(screen.getByTestId('fee-edit'));
    await user.type(screen.getAllByTestId('fee-price-input')[1], '300');
    await user.keyboard('{Escape}');
    expect(screen.getByTestId('leave-guard')).toBeInTheDocument();
    // "Continuer" goes back to the field, with what was typed.
    await user.click(within(screen.getByTestId('leave-guard')).getByText('Continuer'));
    expect(screen.getAllByTestId('fee-price-input')[1]).toHaveFocus();
    expect(screen.getAllByTestId('fee-price-input')[1]).toHaveValue('300');
    await user.keyboard('{Escape}');
    await user.click(screen.getByTestId('leave-confirm'));
    expect(screen.queryByTestId('fee-dialog')).toBeNull();
  });

  it('discounts: tuition by default, a rate or an amount', async () => {
    const user = userEvent.setup();
    show(plan());
    await user.click(screen.getByTestId('rules-edit-sibling'));
    expect(screen.queryByTestId('rule-staff')).toBeNull();
    await user.type(screen.getByTestId('rule-rank2'), '12,5');
    await user.click(screen.getByTestId('rules-save'));
    await waitFor(() => expect(actions.saveRules).toHaveBeenCalled());
    expect(actions.saveRules.mock.calls[0][1]).toEqual({
      version: 4,
      fromMonth: null,
      rules: {
        sibling: [{ rate: '12.5', childRank: 2 }],
        staff: null,
        siblingFeeIds: ['f1'],
        staffFeeIds: [],
      },
    });
  });

  it('staff discount: its own window, the sibling discount does not change (IMP-009)', async () => {
    const user = userEvent.setup();
    show(plan());
    await user.click(screen.getByTestId('rules-edit-staff'));
    await choose(screen.getByTestId('rule-staff-unit'), 'AMOUNT');
    await user.type(screen.getByTestId('rule-staff'), '50');
    await user.click(screen.getByTestId('rules-save'));
    await waitFor(() => expect(actions.saveRules).toHaveBeenCalled());
    expect(actions.saveRules.mock.calls[0][1]).toMatchObject({
      rules: { sibling: [], staff: { amount: '50.000' }, siblingFeeIds: [], staffFeeIds: ['f1'] },
    });
  });
});

describe('ActivationView', () => {
  const preview = (over: Partial<ActivationPreview> = {}): ActivationPreview => ({
    students: 184,
    total: '674936.000',
    discounts: '8904.000',
    toPay: '666032.000',
    canActivate: true,
    missingPrices: [],
    lateStudents: [
      {
        enrolledOn: '2026-11-03',
        student: { id: 's1', matricule: '00132', lastNameFr: 'Ben Salah', firstNameFr: 'Yassine' },
      },
    ],
    registrationFeeSkipped: false,
    ...over,
  });
  const activate = vi.fn();
  const updateDates = vi.fn();
  /** In September no month has passed: nothing is asked about the past. */
  const view = (value: ActivationPreview, today: string, over: Partial<FeePlan> = {}) => (
    <ActivationView
      planRef={REF}
      plan={plan(over)}
      preview={value}
      levels={LEVELS}
      services={[{ id: 's9', nameFr: 'Garderie' }]}
      months={MONTHS}
      today={today}
      subtitle="Collège · 2026-2027"
      action={activate}
      updateDates={updateDates}
    />
  );
  const render = (value: ActivationPreview, locale: 'fr' | 'ar' = 'fr', today = '2026-09-20') =>
    renderWithIntl(view(value, today), locale);
  beforeEach(() => {
    activate.mockResolvedValue({ ok: true, next: '/fee-plan/activate?done=184' });
    updateDates.mockResolvedValue({ ok: true });
  });

  it('no month has passed: the question is not shown (F-110 AC-14)', () => {
    render(preview());
    expect(screen.queryByTestId('activate-since')).toBeNull();
    expect(screen.getByTestId('activate-toPay')).toBeInTheDocument();
  });

  it('since when to charge: no answer in advance, and activation asks for one (F-110 AC-14)', async () => {
    const user = userEvent.setup();
    render(preview(), 'fr', '2027-01-04');
    expect(screen.getByTestId('since-NOW')).not.toBeChecked();
    expect(screen.getByTestId('since-YEAR')).not.toBeChecked();
    expect(screen.queryByTestId('activate-toPay')).toBeNull();
    await user.click(screen.getByTestId('activate-save'));
    expect(screen.getByTestId('since-missing')).toHaveTextContent('Choisissez une réponse');
    expect(activate).not.toHaveBeenCalled();

    await user.click(screen.getByTestId('since-NOW'));
    await waitFor(() => expect(nav.refresh).toHaveBeenCalled());
    expect(updateDates).toHaveBeenCalledWith(REF, {
      version: 4,
      billingStartMonth: '2027-01',
      dueDay: 5,
    });
    // Until the plan has this month, the figures are not those of the answer.
    expect(screen.queryByTestId('activate-toPay')).toBeNull();
  });

  it('the whole year: the months that passed are late (F-110 AC-14)', async () => {
    const user = userEvent.setup();
    render(preview({ alreadyLate: '206080.000' }), 'fr', '2027-01-04');
    await user.click(screen.getByTestId('since-YEAR'));
    expect(updateDates).not.toHaveBeenCalled();
    expect(plain(screen.getByTestId('activate-alreadyLate'))).toBe('206 080,000 DT');
    await user.click(screen.getByTestId('activate-save'));
    await waitFor(() => expect(activate).toHaveBeenCalled());
  });

  it.each(['fr', 'ar'] as const)('%s: once active, what about before (F-110 AC-33)', (locale) => {
    const { unmount } = renderWithIntl(
      <ActivationDone planRef={REF} students={42} start="2027-01" />,
      locale,
    );
    expect(screen.getByTestId('before-hand')).toHaveAttribute(
      'href',
      '/fee-plan/opening-balances?establishment=e1',
    );
    expect(screen.getByTestId('before-file')).toHaveAttribute(
      'href',
      '/fee-plan/opening-balances/file?establishment=e1',
    );
    expect(screen.getByTestId('before-nothing')).toHaveAttribute(
      'href',
      '/fee-plan?establishment=e1&year=y1',
    );
    unmount();
    renderWithIntl(<ActivationDone planRef={REF} students={42} />, locale);
    expect(screen.queryByTestId('activate-before')).toBeNull();
  });

  it('a missing price is named and stops the activation (AC-6)', () => {
    render(
      preview({ canActivate: false, missingPrices: [{ offeredLevelId: 'l8', students: 31 }] }),
    );
    expect(screen.getByTestId('activate-missing')).toHaveTextContent('8ème année : 31 élèves');
    expect(screen.getByTestId('activate-save')).toBeDisabled();
  });

  it('names a subscribed service that is not in the plan', () => {
    render(
      preview({ canActivate: false, missingPrices: [{ schoolServiceId: 's9', students: 3 }] }),
    );
    expect(screen.getByTestId('activate-missing')).toHaveTextContent('Garderie : 3 élèves');
  });

  it.each(['fr', 'ar'] as const)('%s: totals, discounts as a minus', (locale) => {
    render(preview(), locale);
    const unit = locale === 'fr' ? 'DT' : 'د.ت';
    expect(plain(screen.getByTestId('activate-toPay'))).toBe(`666 032,000 ${unit}`);
    expect(plain(screen.getByTestId('activate-discounts'))).toBe(`−8 904,000 ${unit}`);
  });

  it('late students: one month each, only the exceptions are sent (AC-13)', async () => {
    const user = userEvent.setup();
    render(preview());
    await user.click(screen.getByTestId('late-EACH'));
    const item = screen.getByTestId('late-student');
    await choose(within(item).getByTestId('late-month'), '2026-11');
    await user.click(screen.getByTestId('activate-save'));
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith('/fee-plan/activate?done=184'));
    expect(activate).toHaveBeenCalledWith(REF, {
      version: 4,
      lateStudents: 'BILLING_START',
      firstMonths: [{ studentId: 's1', month: '2026-11' }],
      students: 184,
    });
  });
});
