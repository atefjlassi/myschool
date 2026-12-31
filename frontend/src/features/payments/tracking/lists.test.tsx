import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../../../test/intl';
import {
  account,
  E1,
  FAMILY,
  OCTOBER_M,
  OCTOBER_Y,
  PAYMENT,
} from '../../../../test/payment-fixtures';
import {
  cheque,
  chequePage,
  CLASS_A,
  lateFamily,
  latePage,
  LEVEL,
  overview,
  TENANT,
  totals,
} from '../../../../test/tracking-fixtures';
import type { ActionFailure } from '../types';
import { ChequesView } from './components/ChequesView';
import { LateFamiliesView } from './components/LateFamiliesView';
import { GridTotalsLine, NobodyLate, PlanNotActive, UnpricedNotice } from './components/Totals';
import { MoneyCard } from '@/features/home/MoneyCard';

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => nav,
  usePathname: () => '/payments',
  Link: ({ prefetch, scroll, ...props }: React.ComponentProps<'a'> & Record<string, unknown>) => {
    void prefetch;
    void scroll;
    return <a {...props} />;
  },
}));

const TODAY = '2026-12-23';
const plain = (el: HTMLElement) =>
  (el.textContent ?? '').replace(/[\u2066-\u2069]/g, '').replace(/[\u202f\u00a0]/g, ' ');
const calls: Array<{ path: string; body: Record<string, unknown> }> = [];
let answers: Record<string, () => Response>;

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  calls.length = 0;
  answers = {};
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    calls.push({ path, body: JSON.parse(String(init.body)) });
    return answers[path]?.() ?? new Response(null, { status: 500 });
  });
});
afterEach(() => {
  act(() => void toast.dismiss());
  vi.unstubAllGlobals();
});

const LEVELS = [
  {
    id: LEVEL,
    labelFr: '7ème',
    labelAr: 'السابعة',
    students: 20,
    classes: [{ id: CLASS_A, label: '7ème A' }],
  },
];

function late(
  over: Partial<React.ComponentProps<typeof LateFamiliesView>> = {},
  locale: 'fr' | 'ar' = 'fr',
) {
  renderWithIntl(
    <LateFamiliesView
      establishmentId={E1}
      filters={{ sort: 'late,desc', page: 0 }}
      data={latePage()}
      totals={null}
      overview={overview()}
      levels={LEVELS}
      canRecord
      {...over}
    />,
    locale,
  );
  return () => within(screen.getByTestId('late-table'));
}

describe('"Impayés" (F-106 AC-1 to AC-16)', () => {
  it('AC-1, AC-10: a line per family, a phone to call and a payment for this family', () => {
    const table = late();
    const line = plain(table().getByTestId('late-family'));
    for (const text of [
      'Ben Salah',
      'Meriem 7ème A',
      '622,000',
      '06/10/2026',
      '78 jours',
      '2 660,000',
    ]) {
      expect(line).toContain(text);
    }
    expect(table().getByTestId('late-phone')).toHaveAttribute('href', 'tel:+21620000104');
    expect(plain(table().getByTestId('late-phone'))).toContain('+216 20 000 104');
    expect(table().getByTestId('late-pay')).toHaveAttribute(
      'href',
      expect.stringContaining(FAMILY),
    );
  });

  it('AC-3, AC-6, AC-7: earlier year, credit and rejected cheque are said', () => {
    const table = late({
      data: latePage([
        lateFamily({ lateOfEarlierYears: '90.000', credit: '50.000', rejectedCheque: true }),
      ]),
    });
    const line = plain(table().getByTestId('late-family'));
    expect(line).toContain('dont 90,000 d’avant (année passée ou solde d’ouverture)');
    expect(line).toContain('Avoir 50,000');
    expect(line).toContain('Chèque rejeté');
    // The credit is not taken off.
    expect(plain(table().getByTestId('late-amount'))).toContain('622,000');
  });

  it('AC-8: a former school sees names, matricule and amounts: no phone, no link', () => {
    const f = lateFamily();
    const table = late({
      data: latePage([
        {
          ...f,
          contact: null,
          family: { ...f.family, visible: false, lastNameFr: null, lastNameAr: null },
          students: f.students.map((s) => ({ ...s, former: true, className: null })),
        },
      ]),
    });
    const line = table().getByTestId('late-family');
    expect(plain(line)).toContain('00131');
    expect(line).toHaveTextContent('Ancien élève');
    expect(table().queryByTestId('late-phone')).not.toBeInTheDocument();
    expect(table().queryByTestId('late-family-link')).not.toBeInTheDocument();
    expect(document.querySelector('[href^="tel:"]')).toBeNull();
  });

  it('a guardian without a phone: it is said', () => {
    const { contact } = lateFamily();
    late({ data: latePage([lateFamily({ contact: { ...contact!, phone: null } })]) });
    expect(screen.getAllByText('Pas de téléphone').length).toBeGreaterThan(0);
    expect(document.querySelector('[href^="tel:"]')).toBeNull();
  });

  it('AC-5: the late installments of a family, from its account', async () => {
    answers['/bff/family-account'] = () =>
      Response.json(
        account({
          installments: [OCTOBER_M, { ...OCTOBER_Y, label: 'UPCOMING', left: '252.000' }],
        }),
      );
    const table = late();
    await userEvent.click(table().getByTestId('late-details'));
    const lines = plain((await screen.findAllByTestId('late-lines'))[0]);
    expect(lines).toContain('Meriem');
    expect(lines).toContain('Scolarité');
    expect(lines).toContain('05/10/2026');
    expect(lines).toContain('212,000');
    expect(lines).toContain('sur 280,000');
    expect(lines).not.toContain('252,000');
  });

  it('AC-13: the search is kept for a reload, sent in a body, never in the URL', async () => {
    answers['/bff/late-families'] = () => Response.json({ ...latePage(), foundLate: null });
    late({ filters: { sort: 'late,desc', page: 0, situation: 'rejected' } });
    fireEvent.change(screen.getByTestId('late-search'), { target: { value: 'ben' } });
    await waitFor(() =>
      expect(calls[0]).toEqual({
        path: '/bff/late-families',
        body: expect.objectContaining({ q: 'ben', situation: 'rejected', page: 0, totals: false }),
      }),
    );
    expect(nav.replace).not.toHaveBeenCalled();
    expect(Object.values(sessionStorage).join()).toContain('ben');
  });

  it('AC-13: no family for these filters, and clear', async () => {
    late({ filters: { sort: 'late,desc', page: 0, lateDays: 'OVER_60' }, data: latePage([]) });
    await userEvent.click(screen.getByTestId('late-clear'));
    expect(nav.replace).toHaveBeenCalledWith(
      expect.not.stringContaining('late=OVER_60'),
      expect.anything(),
    );
  });

  it('AC-29, AC-31: totals for the OWNER only; with a filter, the total of the lines found', () => {
    late();
    expect(screen.queryByTestId('money-totals')).not.toBeInTheDocument();
  });
  it('AC-29, AC-30: late, to come, cheques not cleared with the part to deposit, found', () => {
    late({
      totals: totals({ foundLate: '622.000' }),
      filters: { sort: 'late,desc', page: 0, situation: 'rejected' },
    });
    const line = plain(screen.getByTestId('money-totals'));
    expect(line).toContain('9 300,500');
    expect(line).toContain('12 familles');
    expect(line).toContain('41 000,000');
    // Rejected cheques are not held any more.
    expect(plain(screen.getByTestId('total-cheques'))).toContain('3 800,250');
    expect(line).toContain('dont 1 500,000 DT à déposer');
    expect(plain(screen.getByTestId('total-found'))).toContain('622,000');
  });

  it('AC-35: nobody is late: the next due date', () => {
    late({ data: latePage([]) });
    expect(plain(screen.getByTestId('nobody-late'))).toContain('05/01/2027');
  });

  it('a list that did not load can be asked again', () => {
    late({ data: null });
    expect(screen.getByTestId('late-error')).toBeInTheDocument();
  });

  it('AC-41: Arabic, amounts left to right', () => {
    const table = late({}, 'ar');
    const line = table().getByTestId('late-family');
    expect(line).toHaveTextContent('بن صالح');
    expect(plain(line)).toContain('622,000');
    expect(table().getByTestId('late-phone').textContent).toContain('\u2066+216 20 000 104\u2069');
  });
});

const ok = async () => ({ ok: true as const });
function cheques(
  over: Partial<React.ComponentProps<typeof ChequesView>> = {},
  acts: Partial<React.ComponentProps<typeof ChequesView>['actions']> = {},
) {
  const actions = {
    deposit: vi.fn(ok),
    undoDeposit: vi.fn(ok),
    clear: vi.fn(ok),
    reject: vi.fn(ok),
    ...acts,
  };
  renderWithIntl(
    <ChequesView
      tenantId={TENANT}
      establishmentId={E1}
      school={account().establishment}
      filters={{ group: 'TO_DEPOSIT', page: 0 }}
      data={chequePage()}
      totals={null}
      overview={overview()}
      today={TODAY}
      canAct
      canRecord
      actions={actions}
      {...over}
    />,
  );
  return actions;
}
const chequeTable = () => within(screen.getByTestId('cheques-table'));

describe('"Chèques et traites" (F-106 AC-17 to AC-26)', () => {
  it('AC-17, AC-18: groups with their number; a line and since how long it waits', () => {
    cheques({
      data: chequePage([cheque(1), cheque(2, { date: '2026-11-01', holderName: 'Sami B.' })]),
    });
    expect(screen.getByTestId('cheques-UPCOMING')).toHaveTextContent('5');
    const [first, second] = chequeTable().getAllByTestId('cheque').map(plain);
    for (const text of [
      '20/12/2026',
      'il y a 3 jours',
      '1204581',
      'BIAT',
      'Ben Salah',
      '100,500',
    ]) {
      expect(first).toContain(text);
    }
    expect(second).toContain('il y a 52 jours');
    expect(second).toContain('Sami B.');
    expect(chequeTable().getAllByTestId('cheque-payment')[0]).toHaveAttribute(
      'href',
      expect.stringContaining(PAYMENT),
    );
  });

  it('AC-18: a rejected cheque has its reason and what is late now; nothing to tick', () => {
    cheques({
      filters: { group: 'REJECTED', page: 0 },
      data: chequePage([
        cheque(1, {
          statusDate: '2026-12-21',
          rejectionReason: 'NOT_ENOUGH_MONEY',
          familyLate: '622.000',
        }),
      ]),
    });
    const line = plain(chequeTable().getByTestId('cheque'));
    expect(line).toContain('rejeté le 21/12/2026');
    expect(line).toContain('En retard : 622,000');
    expect(chequeTable().queryByTestId('cheque-tick')).not.toBeInTheDocument();
  });

  it('AC-21, AC-31: the sum of the ticked ones, then one deposit for all of them', async () => {
    const actions = cheques();
    await userEvent.click(chequeTable().getByTestId('cheques-tick-all'));
    expect(plain(screen.getByTestId('cheques-sum'))).toBe('301,000 DT');
    await userEvent.click(screen.getByTestId('cheques-deposit'));
    expect(plain(await screen.findByTestId('batch-sum'))).toContain('301,000');
    await userEvent.click(screen.getByRole('button', { name: 'Confirmer' }));
    await waitFor(() =>
      expect(actions.deposit).toHaveBeenCalledWith({
        tenantId: TENANT,
        establishmentId: E1,
        cheques: [
          { id: cheque(1).id, version: 1 },
          { id: cheque(2).id, version: 2 },
        ],
        date: TODAY,
      }),
    );
    expect(await screen.findByTestId('cheques-done')).toHaveTextContent('2 marqués');
    expect(screen.queryByTestId('cheques-bar')).not.toBeInTheDocument();
  });

  it('AC-22: a cheque with a later date is said; AC-21: the date is not before the payment', async () => {
    const actions = cheques({
      filters: { group: 'UPCOMING', page: 0 },
      data: chequePage([
        cheque(1, { date: '2027-02-05' }),
        cheque(2, { date: '2027-02-05', method: 'BILL_OF_EXCHANGE' }),
      ]),
    });
    await userEvent.click(chequeTable().getByTestId('cheques-tick-all'));
    await userEvent.click(screen.getByTestId('cheques-deposit'));
    // A traite is given to the bank before its date: not counted.
    expect(await screen.findByTestId('batch-early')).toHaveTextContent('1 chèque porte');
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-11-30' } });
    await userEvent.click(screen.getByRole('button', { name: 'Confirmer' }));
    expect(screen.getByLabelText('Date')).toBeInvalid();
    expect(actions.deposit).not.toHaveBeenCalled();
  });

  it('AC-25: one of them changed: nothing is saved, it is named and the list is read again', async () => {
    const failure: ActionFailure = {
      ok: false,
      code: 'resource.conflict',
      fieldErrors: { 'cheques[1]': 'resource.conflict' },
    };
    cheques({}, { clear: vi.fn(async () => failure) });
    await userEvent.click(chequeTable().getByTestId('cheques-tick-all'));
    await userEvent.click(screen.getByTestId('cheques-clear-many'));
    await userEvent.click(await screen.findByRole('button', { name: 'Confirmer' }));
    expect(plain(await screen.findByTestId('batch-changed'))).toContain('1204582');
    expect(screen.queryByRole('button', { name: 'Confirmer' })).not.toBeInTheDocument();
  });

  it('AC-23, AC-24: at the bank: remove the mark, or cleared not before the deposit', async () => {
    const actions = cheques({
      filters: { group: 'DEPOSITED', page: 0 },
      data: chequePage([cheque(1, { depositedOn: '2026-12-21' })]),
    });
    expect(plain(chequeTable().getByTestId('cheque'))).toContain('remis le 21/12/2026');
    await userEvent.click(chequeTable().getByTestId('cheque-tick'));
    await userEvent.click(screen.getByTestId('cheques-clear-many'));
    fireEvent.change(await screen.findByLabelText('Date'), { target: { value: '2026-12-20' } });
    await userEvent.click(screen.getByRole('button', { name: 'Confirmer' }));
    expect(actions.clear).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-22' } });
    await userEvent.click(screen.getByRole('button', { name: 'Confirmer' }));
    await waitFor(() => expect(actions.clear).toHaveBeenCalledTimes(1));
  });

  it('AC-23: remove the mark', async () => {
    const actions = cheques({
      filters: { group: 'DEPOSITED', page: 0 },
      data: chequePage([cheque(1, { depositedOn: '2026-12-21' })]),
    });
    await userEvent.click(chequeTable().getByTestId('cheque-tick'));
    await userEvent.click(screen.getByTestId('cheques-undo'));
    await userEvent.click(await screen.findByRole('button', { name: 'Confirmer' }));
    await waitFor(() =>
      expect(actions.undoDeposit).toHaveBeenCalledWith({
        tenantId: TENANT,
        establishmentId: E1,
        cheques: [{ id: cheque(1).id, version: 1 }],
      }),
    );
  });

  it('AC-35: the last cheques of the last page of a search left: the page before is asked', async () => {
    answers['/bff/cheques'] = () => {
      const asked = calls.at(-1)!.body.page as number;
      return Response.json({
        ...chequePage(
          asked === 0 ? [cheque(1)] : asked === 1 && calls.length < 3 ? [cheque(2)] : [],
        ),
        page: { number: asked, size: 25, totalElements: 26, totalPages: calls.length < 3 ? 2 : 1 },
      });
    };
    cheques();
    fireEvent.change(screen.getByTestId('cheques-search'), { target: { value: 'ben' } });
    await userEvent.click(await screen.findByRole('button', { name: 'Suivant' }));
    await waitFor(() => expect(plain(chequeTable().getByTestId('cheque'))).toContain('1204582'));
    await userEvent.click(chequeTable().getByTestId('cheque-tick'));
    await userEvent.click(screen.getByTestId('cheques-deposit'));
    await userEvent.click(await screen.findByRole('button', { name: 'Confirmer' }));
    await waitFor(() => expect(plain(chequeTable().getByTestId('cheque'))).toContain('1204581'));
    expect(calls.at(-1)!.body.page).toBe(0);
  });

  it('AC-26: rejected opens the window of F-105 for this cheque', async () => {
    cheques();
    await userEvent.click(chequeTable().getAllByTestId('cheque-reject')[0]);
    await waitFor(() =>
      expect(calls.find((c) => c.path === '/bff/payment-effects')?.body).toMatchObject({
        request: { action: 'REJECT_MEANS', paymentMeansId: cheque(1).id },
      }),
    );
  });

  it('AC-37, AC-43: a secretary or a suspended organization reads only', () => {
    cheques({ canAct: false });
    expect(chequeTable().queryByTestId('cheque-tick')).not.toBeInTheDocument();
    expect(chequeTable().queryByTestId('cheque-reject')).not.toBeInTheDocument();
    expect(chequeTable().getAllByTestId('cheque-payment')).toHaveLength(2);
  });

  it('AC-31: the total of the group for the OWNER only, and never with a filter', () => {
    cheques();
    expect(screen.queryByTestId('cheques-total')).not.toBeInTheDocument();
  });
  it('AC-29: the total of the group', () => {
    cheques({ totals: totals() });
    expect(plain(screen.getByTestId('cheques-total'))).toContain('1 500,000');
  });

  it('AC-35: no cheque yet, or nothing to deposit today', () => {
    cheques({ overview: overview({ anyCheque: false }), data: chequePage([]) });
    expect(screen.getByTestId('cheques-never')).toBeInTheDocument();
  });
  it('AC-35: nothing to deposit: a link to those to come', () => {
    cheques({ data: chequePage([]) });
    expect(screen.getByTestId('cheques-empty')).toHaveTextContent('Rien à déposer aujourd’hui');
    expect(screen.getByRole('link', { name: /À venir »/ })).toBeInTheDocument();
  });

  it('AC-20: search by family or number, in a body', async () => {
    answers['/bff/cheques'] = () => Response.json(chequePage([cheque(3)]));
    cheques();
    fireEvent.change(screen.getByTestId('cheques-search'), { target: { value: '1204583' } });
    await waitFor(() =>
      expect(calls[0]).toEqual({
        path: '/bff/cheques',
        body: { establishmentId: E1, q: '1204583', group: 'TO_DEPOSIT', page: 0 },
      }),
    );
    await waitFor(() => expect(chequeTable().getAllByTestId('cheque')).toHaveLength(1));
    expect(nav.replace).not.toHaveBeenCalled();
  });
});

describe('messages when MySchool cannot know (F-106 AC-35, AC-36)', () => {
  it('prices not active: said, with the way to the prices for who can', () => {
    renderWithIntl(<PlanNotActive canOpen />);
    expect(screen.getByTestId('plan-not-active')).toHaveTextContent('Les tarifs ne sont pas');
    expect(screen.getByTestId('open-fee-plan')).toHaveAttribute('href', '/fee-plan');
  });
  it('nobody is late, without a next due date', () => {
    renderWithIntl(<NobodyLate overview={overview({ nextDueDate: null })} />);
    expect(screen.getByTestId('nobody-late')).not.toHaveTextContent('Prochaine');
  });
  it('never "nobody is late" when it is not known', () => {
    renderWithIntl(<NobodyLate overview={null} />);
    renderWithIntl(<NobodyLate overview={overview({ yearCharged: false })} />);
    expect(screen.queryByTestId('nobody-late')).not.toBeInTheDocument();
    expect(screen.getAllByTestId('late-unknown')[1]).toHaveTextContent('cette année');
  });
  it('students without a price are counted', () => {
    renderWithIntl(<UnpricedNotice n={2} canOpen={false} />);
    expect(screen.getByTestId('unpriced-students')).toHaveTextContent('2 élèves ne sont pas');
    expect(screen.queryByTestId('open-fee-plan')).not.toBeInTheDocument();
  });
  it('AC-29: totals of the class', () => {
    renderWithIntl(
      <GridTotalsLine
        totals={{ late: '212.000', lateStudents: 1, toCome: '280.000', covered: '280.000' }}
      />,
    );
    expect(plain(screen.getByTestId('money-totals'))).toContain('212,000 DT· 1 élève');
  });
});

describe('money card of the home page (F-106 AC-32 to AC-35)', () => {
  const establishment = {
    id: E1,
    nameFr: 'Collège',
    nameAr: 'المدرسة',
    roles: ['OWNER' as const],
  } as unknown as React.ComponentProps<typeof MoneyCard>['money']['establishment'];
  const card = (over = {}, named = false) =>
    renderWithIntl(
      <MoneyCard
        named={named}
        money={{ establishment, overview: overview(), totals: totals(), ...over }}
      />,
    );

  it('AC-32: amounts and the year in four parts for the OWNER', () => {
    card({}, true);
    const all = plain(screen.getByTestId('home-money'));
    expect(all).toContain('Collège');
    expect(all).toContain('9 300,500');
    expect(plain(screen.getByTestId('home-deposit'))).toContain('1 500,000');
    expect(all).toContain('Total demandé 100 000,000');
    expect(plain(screen.getByTestId('home-year-toCome'))).toContain('37 349,250');
    expect(plain(screen.getByTestId('home-earlier'))).toContain('450,000');
  });

  it('AC-33: two numbers without amounts for the others', () => {
    card({ totals: null });
    expect(plain(screen.getByTestId('home-late'))).toBe('12familles en retard');
    expect(plain(screen.getByTestId('home-deposit'))).toBe('3chèques et traites à déposer');
    expect(plain(screen.getByTestId('home-money'))).not.toMatch(/DT|TND|\d,\d{3}/);
    expect(screen.queryByTestId('home-year')).not.toBeInTheDocument();
  });

  it('AC-34: each number opens its list on this establishment', () => {
    card();
    const href = (id: string) => screen.getByTestId(id).getAttribute('href');
    expect(href('home-late')).toMatch(new RegExp(`establishment=${E1}.*tab=late`));
    expect(href('home-deposit')).toMatch(new RegExp(`establishment=${E1}.*tab=cheques`));
    expect(href('home-money-grid')).toContain(`establishment=${E1}`);
  });

  it('AC-34: a card that did not load says so', () => {
    card({ overview: null, totals: null });
    expect(screen.getByTestId('home-money-error')).toBeInTheDocument();
  });

  it('AC-35: prices not active: no "0 late"', () => {
    card({ overview: overview({ charged: false, lateFamilies: 0 }) });
    expect(screen.getByTestId('home-money-off')).toBeInTheDocument();
    expect(screen.queryByTestId('home-late')).not.toBeInTheDocument();
  });
});
