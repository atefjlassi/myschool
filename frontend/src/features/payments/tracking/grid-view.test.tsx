import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { useEffect, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { choose } from '../../../../test/choose';
import { renderWithIntl } from '../../../../test/intl';
import {
  account,
  BALANCE,
  E1,
  installment,
  means,
  MERIEM,
  OCTOBER_Y,
  PAYMENT,
  YEAR,
} from '../../../../test/payment-fixtures';
import {
  cell,
  grid,
  gridPayment,
  LEVEL,
  meriem,
  paidRow,
  row,
  TENANT,
} from '../../../../test/tracking-fixtures';
import type { ActionFailure, GridClick, GridMonthAnswer, GridPayment, PaymentGrid } from '../types';
import { GridView } from './components/GridView';

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => nav,
  Link: ({ prefetch, scroll, ...props }: React.ComponentProps<'a'> & Record<string, unknown>) => {
    void prefetch;
    void scroll;
    return <a {...props} />;
  },
}));

const TODAY = '2026-12-23';
const plain = (el: HTMLElement) =>
  (el.textContent ?? '').replace(/[\u2066-\u2069]/g, '').replace(/[\u202f\u00a0]/g, ' ');

let wide = true;
const calls: Array<{ path: string; body: Record<string, unknown> }> = [];
let answers: Record<string, () => Response>;

beforeEach(() => {
  wide = true;
  nav.refresh.mockReset();
  nav.replace.mockReset();
  nav.push.mockReset();
  localStorage.clear();
  localStorage.setItem('myschool.payment-grid.help', '1');
  calls.length = 0;
  answers = {};
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('80rem') ? wide : false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  Element.prototype.scrollIntoView = () => {};
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    calls.push({ path, body: JSON.parse(String(init.body)) });
    return answers[path]?.() ?? new Response(null, { status: 500 });
  });
});
afterEach(() => {
  act(() => void toast.dismiss());
});

const click = (over: Partial<GridClick> = {}): GridClick => ({
  paymentId: PAYMENT,
  paymentVersion: 0,
  receipt: { academicYearLabel: '2026-2027', number: 57 },
  amount: '280.000',
  undoUntil: '2026-12-23T10:10:00Z',
  row: paidRow('2026-12'),
  ...over,
});
const ok = async () => ({ ok: true as const });
const no = (code: string, more: Partial<ActionFailure> = {}) => ({
  ok: false as const,
  code,
  ...more,
});

function view(
  over: Partial<React.ComponentProps<typeof GridView>> = {},
  acts: Partial<React.ComponentProps<typeof GridView>['actions']> = {},
  locale: 'fr' | 'ar' = 'fr',
) {
  const actions = {
    pay: vi.fn(async () => ({ ok: true as const, click: click() })),
    record: vi.fn(async () => ({
      ok: true as const,
      paymentId: PAYMENT,
      receipt: { academicYearLabel: '2026-2027', number: 58 },
    })),
    spendCredit: vi.fn(ok),
    undo: vi.fn(ok),
    cancel: vi.fn(ok),
    deposit: vi.fn(ok),
    undoDeposit: vi.fn(ok),
    clear: vi.fn(ok),
    reject: vi.fn(ok),
    return: vi.fn(ok),
    putBack: vi.fn(ok),
    ...acts,
  };
  renderWithIntl(
    <GridView
      tenantId={TENANT}
      establishmentId={E1}
      place={{ year: YEAR, level: LEVEL }}
      grid={grid()}
      years={[{ id: YEAR, label: '2026-2027' }]}
      levels={[{ id: LEVEL, labelFr: '7ème', labelAr: 'السابعة', students: 3, classes: [] }]}
      today={TODAY}
      readOnly={false}
      canChangeStatus
      leads={false}
      actions={actions}
      {...over}
    />,
    locale,
  );
  return actions;
}
const rowOf = (n = 0) => screen.getAllByTestId('grid-row')[n];
const box = (month: string, n = 0) => within(rowOf(n)).getByTestId(`box-${month}`);
const circle = (month: string, n = 0) => within(box(month, n)).getByTestId('box-circle');
const amount = (month: string, n = 0) => within(box(month, n)).getByTestId('box-amount');

const monthAnswer = (
  payments: GridPayment[],
  left = '0.000',
  over: Partial<GridMonthAnswer> = {},
): GridMonthAnswer => ({
  box: {
    student: meriem,
    familyId: account().family.id,
    cell: cell('2026-12', '280.000', left, left === '0.000' ? 'PAID' : 'UPCOMING'),
    installments: [installment(12, '2026-12', MERIEM, '280.000', { left })],
    payments,
  },
  account: account({
    installments: [installment(12, '2026-12', MERIEM, '280.000', { left }), OCTOBER_Y],
  }),
  ...over,
});

describe('one click (F-106 AC-47, AC-55, AC-56)', () => {
  it('saves what is left in cash, shows the new box, undo, print, and the older late month', async () => {
    const actions = view();
    fireEvent.click(circle('2026-12'));
    expect(actions.pay).toHaveBeenCalledWith({
      tenantId: TENANT,
      establishmentId: E1,
      academicYearId: YEAR,
      paymentDate: TODAY,
      studentId: MERIEM,
      month: '2026-12',
      left: '280.000',
      idempotencyKey: expect.any(String),
    });
    const message = await screen.findByTestId('grid-saved');
    expect(plain(message)).toMatch(/280,000 DT en espèces, reçu 2026-2027 \/ 00057/);
    expect(plain(message)).toContain('Novembre est encore en retard');
    expect(box('2026-12')).toHaveAttribute('data-label', 'PAID');

    fireEvent.click(screen.getByTestId('grid-undo'));
    await waitFor(() =>
      expect(actions.undo).toHaveBeenCalledWith(
        expect.objectContaining({ paymentId: PAYMENT, version: 0, reason: 'Erreur de saisie' }),
      ),
    );
    expect(nav.refresh).toHaveBeenCalled();
  });

  it('AC-55: a double click gives one payment, and does not open the box', async () => {
    const actions = view();
    fireEvent.click(circle('2026-12'));
    fireEvent.click(circle('2026-12'));
    await screen.findByTestId('grid-saved');
    fireEvent.click(circle('2026-12'));
    expect(actions.pay).toHaveBeenCalledTimes(1);
    expect(actions.undo).not.toHaveBeenCalled();
    expect(actions.cancel).not.toHaveBeenCalled();
    expect(screen.queryByTestId('month-window')).not.toBeInTheDocument();
  });

  it('AC-55: with a filter on, the row stays: the second press never lands on the next student', async () => {
    const other = row({ student: { ...meriem, id: 'x', matricule: '00300' } });
    const actions = view({ grid: grid({ students: [row({ late: '0.000' }), other] }) });
    await choose(screen.getByTestId('grid-unpaid'), '2026-12');
    expect(screen.getAllByTestId('grid-row')).toHaveLength(2);
    fireEvent.click(circle('2026-12'));
    await screen.findByTestId('grid-saved');
    expect(box('2026-12')).toHaveAttribute('data-label', 'PAID');
    expect(screen.getAllByTestId('grid-row')).toHaveLength(2);
    fireEvent.click(circle('2026-12'));
    expect(actions.pay).toHaveBeenCalledTimes(1);
    // Another choice of filter: only those who have not paid.
    await choose(screen.getByTestId('grid-unpaid'), '');
    await choose(screen.getByTestId('grid-unpaid'), '2026-12');
    expect(screen.getAllByTestId('grid-row')).toHaveLength(1);
  });

  it('AC-52: a click right after "Annuler" is a new click, not the end of a double click', async () => {
    // As after the refresh that follows the undo: not paid.
    const pay = vi.fn(async () => ({ ok: true as const, click: click({ row: row() }) }));
    view({}, { pay });
    vi.spyOn(Date, 'now').mockReturnValue(10_000);
    fireEvent.click(circle('2026-12'));
    fireEvent.click(await screen.findByTestId('grid-undo'));
    await waitFor(() => expect(screen.getByTestId('grid-saved')).toHaveTextContent(/annulé/));
    fireEvent.click(circle('2026-12'));
    vi.mocked(Date.now).mockRestore();
    expect(pay).toHaveBeenCalledTimes(2);
  });

  it('AC-52: the receipt was opened: a director still undoes, with their own right', async () => {
    const undo = vi.fn(async () => no('payment.undoNotAllowed'));
    const actions = view({ leads: true }, { undo });
    fireEvent.click(circle('2026-12'));
    fireEvent.click(await screen.findByTestId('grid-undo'));
    await waitFor(() => expect(actions.cancel).toHaveBeenCalledTimes(1));
  });

  it('AC-56: never paid on the screen before it is saved; a refusal is said', async () => {
    let answer: (r: ActionFailure) => void = () => {};
    const actions = view(
      {},
      { pay: vi.fn(() => new Promise<never>((r) => (answer = r as never))) },
    );
    fireEvent.click(circle('2026-12'));
    expect(box('2026-12')).toHaveAttribute('data-label', 'UPCOMING');
    expect(box('2026-12')).toHaveAttribute('data-pending', 'true');
    await act(async () => answer(no('server.error')));
    expect(await screen.findByTestId('grid-failed')).toHaveAttribute('role', 'alert');
    expect(box('2026-12')).toHaveAttribute('data-label', 'UPCOMING');
    expect(box('2026-12')).not.toHaveAttribute('data-pending');
    expect(actions.pay).toHaveBeenCalledTimes(1);
  });

  it('AC-55: a lost answer is asked again with the same key, another refusal with a new one', async () => {
    const pay = vi
      .fn()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce(no('tenant.suspended'))
      .mockResolvedValue({ ok: true, click: click() });
    const now = vi.spyOn(Date, 'now');
    now.mockReturnValue(10_000);
    view({}, { pay });
    const again = async (n: number) => {
      now.mockReturnValue(10_000 * (n + 1));
      await act(async () => fireEvent.click(circle('2026-12')));
      await waitFor(() => expect(pay).toHaveBeenCalledTimes(n));
    };
    for (const n of [1, 2, 3]) await again(n);
    now.mockRestore();
    const keys = pay.mock.calls.map(([input]) => input.idempotencyKey);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[1]);
  });

  it('AC-56: a lost click that was saved after all: its key is not used again', async () => {
    const pay = vi
      .fn()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValue({ ok: true, click: click() });
    const actions = { pay } as unknown as React.ComponentProps<typeof GridView>['actions'];
    const table = (g: PaymentGrid) => (
      <GridView
        tenantId={TENANT}
        establishmentId={E1}
        place={{ year: YEAR, level: LEVEL }}
        grid={g}
        years={[]}
        levels={[]}
        today={TODAY}
        readOnly={false}
        canChangeStatus
        leads
        actions={actions}
      />
    );
    let show: (g: PaymentGrid) => void = () => {};
    function Page() {
      const [g, setG] = useState(grid());
      useEffect(() => {
        show = setG;
      }, []);
      return table(g);
    }
    renderWithIntl(<Page />);
    await act(async () => fireEvent.click(circle('2026-12')));
    await screen.findByTestId('grid-failed');
    // The page says it is paid; then somebody cancels it.
    act(() => show(grid({ students: [paidRow('2026-12')] })));
    act(() => show(grid()));
    const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 5_000);
    await act(async () => fireEvent.click(circle('2026-12')));
    now.mockRestore();
    expect(pay).toHaveBeenCalledTimes(2);
    expect(pay.mock.calls[1][0].idempotencyKey).not.toBe(pay.mock.calls[0][0].idempotencyKey);
  });

  it('AC-55: somebody else was faster: it is said and the table is asked again', async () => {
    view({}, { pay: vi.fn(async () => no('resource.conflict')) });
    fireEvent.click(circle('2026-12'));
    expect(plain(await screen.findByTestId('grid-failed'))).toContain('Ce mois vient de changer');
    expect(nav.refresh).toHaveBeenCalled();
  });

  it('AC-52: a paid or covered month opens its details, never a cancellation', async () => {
    answers['/bff/grid-months'] = () => Response.json(monthAnswer([gridPayment()]));
    const actions = view();
    fireEvent.click(circle('2026-10'));
    expect(await screen.findByTestId('window-paid')).toBeInTheDocument();
    expect(actions.pay).not.toHaveBeenCalled();
    expect(actions.undo).not.toHaveBeenCalled();
  });

  it.each([
    ['AC-54: a credit', { students: [row({ credit: '50.000' })] }, {}, '2026-12'],
    [
      'AC-57: the column "Avant"',
      { students: [row({ cells: [cell('before', '90.000', '90.000', 'LATE'), ...row().cells] })] },
      {},
      'before',
    ],
    ['AC-43: a suspended organization', {}, { readOnly: true }, '2026-12'],
  ] as const)('%s goes through the window', async (_, data, props, month) => {
    answers['/bff/grid-months'] = () => Response.json(monthAnswer([], '280.000'));
    const actions = view({ grid: grid(data as unknown as Partial<PaymentGrid>), ...props });
    fireEvent.click(circle(month));
    expect(await screen.findByTestId('month-window')).toBeInTheDocument();
    await waitFor(() => expect(calls[0]?.body).toMatchObject({ month, studentId: MERIEM }));
    expect(actions.pay).not.toHaveBeenCalled();
  });

  it('AC-54: a credit the table did not know opens the window too', async () => {
    answers['/bff/grid-months'] = () => Response.json(monthAnswer([], '280.000'));
    view({}, { pay: vi.fn(async () => no('payment.creditAvailable')) });
    fireEvent.click(circle('2026-12'));
    expect(await screen.findByTestId('month-window')).toBeInTheDocument();
  });

  it('AC-48: the date above the table goes with each click, inside its limits', async () => {
    const actions = view();
    const date = screen.getByLabelText('Date des paiements');
    expect(date).toHaveValue('23/12/2026');
    fireEvent.change(date, { target: { value: '2026-12-01' } });
    fireEvent.click(circle('2026-12'));
    expect(plain(await screen.findByTestId('grid-failed'))).toContain('Corrigez');
    expect(actions.pay).not.toHaveBeenCalled();
    fireEvent.change(date, { target: { value: '2026-12-22' } });
    fireEvent.click(circle('2026-11'));
    await waitFor(() =>
      expect(actions.pay).toHaveBeenCalledWith(
        expect.objectContaining({ paymentDate: '2026-12-22', left: '212.000' }),
      ),
    );
  });
});

it('AC-48: another class keeps the date of the payments, and drops the filters', async () => {
  let go: (level: string) => void = () => {};
  const pay = vi.fn(async () => ({ ok: true as const, click: click() }));
  function Page() {
    const [level, setLevel] = useState(LEVEL);
    useEffect(() => {
      go = setLevel;
    }, []);
    return (
      <GridView
        tenantId={TENANT}
        establishmentId={E1}
        place={{ year: YEAR, level }}
        grid={grid()}
        years={[]}
        levels={[]}
        today={TODAY}
        readOnly={false}
        canChangeStatus
        leads={false}
        actions={{ pay } as unknown as React.ComponentProps<typeof GridView>['actions']}
      />
    );
  }
  renderWithIntl(<Page />);
  fireEvent.change(screen.getByLabelText('Date des paiements'), {
    target: { value: '2026-12-22' },
  });
  fireEvent.click(screen.getByTestId('grid-late-only'));
  act(() => go('other'));
  expect(screen.getByLabelText('Date des paiements')).toHaveValue('22/12/2026');
  expect(screen.getAllByTestId('grid-row')).toHaveLength(3);
  fireEvent.click(circle('2026-12'));
  await waitFor(() =>
    expect(pay).toHaveBeenCalledWith(expect.objectContaining({ paymentDate: '2026-12-22' })),
  );
});

describe('the table (F-106 AC-45, AC-46, AC-57 to AC-60)', () => {
  it('AC-42, AC-46: the state and the amount are said, not only a colour', () => {
    view();
    expect(plain(rowOf())).toContain('En retard 212,000');
    const label = (month: string) =>
      (amount(month).getAttribute('aria-label') ?? '').replace(/[\u2066-\u2069]/g, '');
    expect(label('2026-10')).toContain('Payé, 280,000');
    expect(label('2026-11')).toMatch(/En retard, reste 212,000, une partie est reçue/);
    expect(label('2027-01')).toContain('Couvert par chèque ou traite');
    expect(within(box('2026-11')).getByTestId('box-amount')).toHaveTextContent('212');
  });

  it('AC-57: "Avant" is there only when somebody has an older debt', () => {
    view();
    expect(screen.queryByRole('columnheader', { name: 'Avant' })).not.toBeInTheDocument();
  });

  it('AC-58: marks of the student; no link when F-102 hides them', () => {
    view({
      grid: grid({
        students: [
          row({ student: { ...meriem, visible: false }, former: true, rejectedCheque: true }),
        ],
      }),
    });
    expect(rowOf()).toHaveTextContent('Ancien élève');
    expect(rowOf()).toHaveTextContent('Chèque rejeté');
    expect(screen.getByTestId('grid-student').tagName).toBe('SPAN');
  });

  it('AC-59: filters inside the table, and clear', async () => {
    view();
    expect(screen.getAllByTestId('grid-row')).toHaveLength(3);
    await userEvent.click(screen.getByTestId('grid-late-only'));
    expect(screen.getAllByTestId('grid-row')).toHaveLength(1);
    fireEvent.change(screen.getByLabelText('Élève'), { target: { value: 'zzz' } });
    await userEvent.click(screen.getByTestId('grid-clear'));
    expect(screen.getAllByTestId('grid-row')).toHaveLength(3);
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it('AC-60: one Tab stop; the arrows go from box to box', () => {
    view();
    const table = screen.getByTestId('grid-scroll');
    const stops = () => table.querySelectorAll('[data-stop][tabindex="0"]');
    expect(stops()).toHaveLength(1);
    const first = stops()[0] as HTMLElement;
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(circle('2026-10')).toHaveFocus();
    fireEvent.keyDown(circle('2026-10'), { key: 'ArrowRight' });
    expect(amount('2026-10')).toHaveFocus();
    fireEvent.keyDown(amount('2026-10'), { key: 'End' });
    expect(amount('2027-01')).toHaveFocus();
    fireEvent.keyDown(amount('2027-01'), { key: 'Home' });
    expect(within(rowOf()).getByTestId('grid-student')).toHaveFocus();
    expect(stops()).toHaveLength(1);
  });

  it('AC-60: the row below keeps the month; in Arabic the left arrow goes forward', () => {
    view({ grid: grid({ students: [row(), row({ student: { ...meriem, id: 'x' } })] }) }, {}, 'ar');
    circle('2026-11').focus();
    fireEvent.keyDown(circle('2026-11'), { key: 'ArrowDown' });
    expect(circle('2026-11', 1)).toHaveFocus();
    fireEvent.keyDown(circle('2026-11', 1), { key: 'ArrowLeft' });
    expect(amount('2026-11', 1)).toHaveFocus();
  });

  it('AC-60: on a phone, one month as a list, with the same click', async () => {
    wide = false;
    const actions = view();
    expect(screen.queryByTestId('grid-scroll')).not.toBeInTheDocument();
    const boxes = screen.getAllByTestId('box-2026-12');
    fireEvent.click(within(boxes[0]).getByTestId('box-circle'));
    expect(actions.pay).toHaveBeenCalledWith(expect.objectContaining({ month: '2026-12' }));
    await screen.findByTestId('grid-saved');
  });

  it('AC-35: students, but the prices of this year are not active', () => {
    view({ leads: true, grid: grid({ students: [row({ cells: [] })], months: [] }) });
    expect(screen.getByTestId('grid-not-charged')).toHaveTextContent('Les tarifs ne sont pas');
    expect(screen.getByTestId('open-fee-plan')).toBeInTheDocument();
    expect(screen.queryByTestId('grid-empty')).not.toBeInTheDocument();
  });

  it('nobody at this level; and the help until it is read', async () => {
    localStorage.clear();
    view({ grid: grid({ students: [], months: [] }) });
    expect(screen.getByTestId('grid-empty')).toBeInTheDocument();
    await userEvent.click(screen.getByTestId('grid-help-ok'));
    expect(screen.queryByTestId('grid-help-ok')).not.toBeInTheDocument();
    expect(localStorage.getItem('myschool.payment-grid.help')).toBe('1');
  });
});

describe('the window of a box (F-106 AC-49 to AC-54)', () => {
  async function open(answer: GridMonthAnswer, props = {}, acts = {}, month = '2026-12') {
    answers['/bff/grid-months'] = () => Response.json(answer);
    const actions = view(props, acts);
    fireEvent.click(amount(month));
    await screen.findByTestId('month-window');
    await waitFor(() => expect(screen.queryByText('Chargement…')).not.toBeInTheDocument());
    return actions;
  }

  it('F-110 AC-11: money paid before MySchool has no receipt, nothing to print or cancel', async () => {
    const answer = monthAnswer([], '0.000');
    answer.box.openingPayment = {
      amountHere: '280.000',
      recordedAt: '2026-12-31T09:00:00Z',
      recordedBy: { userId: 'u9', displayName: 'Salma B.' },
    };
    await open(answer);
    const paid = plain(screen.getByTestId('window-paid-before'));
    expect(paid).toContain('Payé avant MySchool');
    expect(paid).toContain('Saisi par Salma B. le 31/12/2026');
    expect(paid).toContain('280,000');
    expect(screen.queryByTestId('window-print')).toBeNull();
    expect(screen.queryByTestId('window-unpaid')).toBeNull();
  });

  it('AC-49: a part by cheque, with its bank, number and date', async () => {
    const actions = await open(monthAnswer([], '280.000'));
    await userEvent.click(screen.getByTestId('window-CHEQUE'));
    fireEvent.change(screen.getByLabelText(/Montant/), { target: { value: '100' } });
    await userEvent.click(screen.getByTestId('window-save'));
    // Missing: said under the fields, nothing is sent.
    expect(actions.record).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Banque')).toBeInvalid();
    fireEvent.change(screen.getByLabelText('Banque'), { target: { value: 'BIAT' } });
    fireEvent.change(screen.getByLabelText('Numéro'), { target: { value: '1204590' } });
    fireEvent.change(screen.getByLabelText('Date écrite dessus'), {
      target: { value: '2027-01-05' },
    });
    await userEvent.click(screen.getByTestId('window-save'));
    await waitFor(() => expect(actions.record).toHaveBeenCalledTimes(1));
    const [input] = vi.mocked(actions.record).mock.calls[0] as unknown as [Record<string, unknown>];
    expect(input).toMatchObject({
      means: [{ method: 'CHEQUE', amount: '100.000', bank: 'BIAT', number: '1204590' }],
      sharing: [{ amount: '100.000', left: '280.000' }],
      confirmPossibleDuplicate: false,
    });
    expect(plain(await screen.findByTestId('grid-saved'))).toContain('2026-2027 / 00058');
  });

  it('AC-50: another month of the family on the same receipt; the amount follows', async () => {
    const actions = await open(monthAnswer([], '280.000'));
    expect(screen.getByLabelText(/Montant/)).toHaveValue('280,000');
    await userEvent.click(screen.getByTestId('also-2026-10'));
    expect(screen.getByLabelText(/Montant/)).toHaveValue('532,000');
    expect(screen.getByTestId('window-several')).toHaveAttribute(
      'href',
      expect.stringContaining('family='),
    );
    await userEvent.click(screen.getByTestId('window-save'));
    await waitFor(() => expect(actions.record).toHaveBeenCalledTimes(1));
    const [input] = vi.mocked(actions.record).mock.calls[0] as unknown as [{ sharing: unknown[] }];
    expect(input.sharing).toHaveLength(2);
  });

  it('AC-49: more than what is ticked is refused before sending', async () => {
    const actions = await open(monthAnswer([], '280.000'));
    fireEvent.change(screen.getByLabelText(/Montant/), { target: { value: '300' } });
    await userEvent.click(screen.getByTestId('window-save'));
    expect(screen.getByLabelText(/Montant/)).toBeInvalid();
    expect(actions.record).not.toHaveBeenCalled();
  });

  it('AC-55: somebody was faster: it is said, and the window shows what is true now', async () => {
    const record = vi.fn(async () => {
      answers['/bff/grid-months'] = () => Response.json(monthAnswer([gridPayment()]));
      return no('resource.conflict');
    });
    await open(monthAnswer([], '280.000'), {}, { record });
    await userEvent.click(screen.getByTestId('window-save'));
    expect(await screen.findByTestId('window-changed')).toHaveTextContent('Rien n’est enregistré');
    expect(await screen.findByTestId('window-paid')).toBeInTheDocument();
    expect(screen.getByTestId('window-changed')).toBeInTheDocument();
  });

  it('AC-54: the credit is offered first', async () => {
    await open(
      monthAnswer([], '280.000', {
        account: account({
          balance: { ...BALANCE, credit: '50.000' },
          allowedActions: ['RECORD_PAYMENT', 'USE_CREDIT'],
        }),
      }),
    );
    expect(plain(screen.getByTestId('window-credit'))).toContain('50,000');
    expect(screen.getByTestId('window-use-credit')).toBeEnabled();
  });

  it("AC-51, AC-52: details of one's own click, and back to not paid", async () => {
    const own = gridPayment({ undoUntil: '2026-12-23T10:10:00Z' });
    const actions = await open(monthAnswer([own]), {}, {}, '2026-10');
    const paid = plain(screen.getByTestId('window-paid'));
    for (const text of ['23/12/2026', 'Espèces', '2026-2027 / 00057', 'Hela Zouari', '280,000']) {
      expect(paid).toContain(text);
    }
    await userEvent.click(screen.getByTestId('window-unpaid'));
    await waitFor(() =>
      expect(actions.undo).toHaveBeenCalledWith(
        expect.objectContaining({ paymentId: PAYMENT, version: 4, reason: 'Erreur de saisie' }),
      ),
    );
    expect(actions.cancel).not.toHaveBeenCalled();
    expect(plain(await screen.findByTestId('grid-saved'))).toContain('Paiement annulé');
  });

  it('AC-52: the 10 minutes ended meanwhile: a director still cancels, with their own right', async () => {
    const own = gridPayment({ undoUntil: '2026-12-23T10:10:00Z', canCancel: true });
    const undo = vi.fn(async () => no('payment.undoNotAllowed'));
    const actions = await open(monthAnswer([own]), {}, { undo }, '2026-10');
    await userEvent.click(screen.getByTestId('window-unpaid'));
    await waitFor(() => expect(actions.cancel).toHaveBeenCalledTimes(1));
  });

  it('AC-52: an older payment: the secretary is sent to the director', async () => {
    await open(monthAnswer([gridPayment()]), {}, {}, '2026-10');
    expect(screen.queryByTestId('window-unpaid')).not.toBeInTheDocument();
    expect(screen.getByTestId('window-ask-director')).toBeInTheDocument();
  });

  it('AC-53: a payment with other months shows everything and asks for a reason', async () => {
    answers['/bff/payment-effects'] = () =>
      Response.json({
        balanceBefore: BALANCE,
        balanceAfter: BALANCE,
        dueAgain: [],
        pays: [],
      });
    const actions = await open(
      monthAnswer([gridPayment({ onlyThisMonth: false, canCancel: true })]),
      {},
      {},
      '2026-10',
    );
    await userEvent.click(screen.getByTestId('window-unpaid'));
    expect(actions.cancel).not.toHaveBeenCalled();
    const save = await screen.findByTestId('window-cancel-save');
    await waitFor(() => expect(save).toBeEnabled());
    await userEvent.click(save);
    expect(actions.cancel).not.toHaveBeenCalled();
    fireEvent.change(document.getElementById('window-cancel-reason')!, {
      target: { value: 'Mauvaise famille' },
    });
    await userEvent.click(save);
    await waitFor(() =>
      expect(actions.cancel).toHaveBeenCalledWith(
        expect.objectContaining({ reason: 'Mauvaise famille', version: 4 }),
      ),
    );
  });

  const paper = (over = {}) =>
    gridPayment({
      means: means({
        amount: '280.000',
        allowedActions: ['CLEAR', 'REJECT', 'RETURN', 'DEPOSIT'],
        ...over,
      }),
    });

  it('AC-51: the status of a cheque is changed here, with its date', async () => {
    const actions = await open(monthAnswer([paper()]), {}, {}, '2027-01');
    expect(screen.getByTestId('paper-save')).toBeDisabled();
    await userEvent.click(screen.getByTestId('paper-DEPOSITED'));
    await userEvent.click(screen.getByTestId('paper-save'));
    await waitFor(() =>
      expect(actions.deposit).toHaveBeenCalledWith({
        tenantId: TENANT,
        establishmentId: E1,
        cheques: [{ id: means().id, version: 4 }],
        date: TODAY,
      }),
    );
  });

  it('AC-51: rejected needs the reason of the bank', async () => {
    const actions = await open(monthAnswer([paper()]), {}, {}, '2027-01');
    await userEvent.click(screen.getByTestId('paper-REJECTED'));
    expect(screen.getByTestId('paper-effect')).toHaveTextContent('de nouveau à payer');
    await userEvent.click(screen.getByTestId('paper-save'));
    expect(actions.reject).not.toHaveBeenCalled();
    expect(screen.getByTestId('month-window')).toHaveTextContent(/Choisissez/);
  });

  it('AC-27: at the bank, it cannot be returned to the family', async () => {
    await open(
      monthAnswer([
        paper({
          depositedOn: '2026-12-20',
          allowedActions: ['CLEAR', 'REJECT', 'UNDO_DEPOSIT'],
        }),
      ]),
      {},
      {},
      '2027-01',
    );
    expect(screen.getByTestId('paper-RETURNED')).toHaveAttribute('data-disabled');
    expect(screen.getByTestId('paper-states')).toHaveTextContent('Il est à la banque');
  });

  it('AC-22: a cheque with a later date is said, not refused', async () => {
    const actions = await open(monthAnswer([paper({ date: '2027-02-05' })]), {}, {}, '2027-01');
    await userEvent.click(screen.getByTestId('paper-DEPOSITED'));
    expect(screen.getByTestId('paper-early')).toBeInTheDocument();
    await userEvent.click(screen.getByTestId('paper-save'));
    await waitFor(() => expect(actions.deposit).toHaveBeenCalled());
  });

  it('AC-37: a secretary reads the status and changes nothing', async () => {
    await open(monthAnswer([paper()]), { canChangeStatus: false }, {}, '2027-01');
    expect(screen.queryByTestId('paper-states')).not.toBeInTheDocument();
    expect(screen.queryByTestId('paper-save')).not.toBeInTheDocument();
  });

  it('an answer that does not come can be asked again', async () => {
    view();
    fireEvent.click(amount('2026-12'));
    expect(await screen.findByTestId('window-error')).toBeInTheDocument();
    answers['/bff/grid-months'] = () => Response.json(monthAnswer([], '280.000'));
    await userEvent.click(within(screen.getByTestId('window-error')).getByRole('button'));
    expect(await screen.findByTestId('window-save')).toBeInTheDocument();
  });
});
