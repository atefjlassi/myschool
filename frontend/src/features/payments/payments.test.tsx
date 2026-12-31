import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { choose } from '../../../test/choose';
import { renderWithIntl } from '../../../test/intl';
import {
  account,
  BALANCE,
  desk,
  DIRECTOR,
  E1,
  FAMILY,
  means,
  OCTOBER_M,
  OCTOBER_Y,
  payment,
  PAYMENT,
  PROPOSAL,
  SECRETARY,
} from '../../../test/payment-fixtures';
import { CashDeskView } from './components/CashDeskView';
import { NewPaymentForm } from './components/NewPaymentForm';
import { PaymentsList } from './components/PaymentsList';
import { type PaymentActions, PaymentView } from './components/PaymentView';
import { ReceiptView } from './components/ReceiptView';
import { SavedView } from './components/SavedView';
import { paperOf } from './format';
import { forgetReceipt, openReceipt } from './receipt-store';
import type {
  FamilyAccount,
  Payment,
  PaymentEffect,
  PaymentPage,
  PossibleDuplicate,
  SharingProposal,
} from './types';

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => nav,
  Link: ({ prefetch, scroll, ...props }: React.ComponentProps<'a'> & Record<string, unknown>) => {
    void prefetch;
    void scroll;
    return <a {...props} />;
  },
}));
vi.mock('@/lib/dates', async (original) => {
  const real = await original<typeof import('@/lib/dates')>();
  return {
    ...real,
    todayInTunis: (now?: Date) => (now ? real.todayInTunis(now) : '2026-12-23'),
  };
});

const TODAY = '2026-12-23';
const plain = (el: HTMLElement) =>
  (el.textContent ?? '').replace(/[\u2066-\u2069]/g, '').replace(/[\u202f\u00a0]/g, ' ');

/** Answers of the BFF by path; the bodies are kept. */
const calls: Array<{ path: string; body: Record<string, unknown> }> = [];
let answers: Record<string, (body: Record<string, unknown>) => Response>;
const callsTo = (path: string) => calls.filter((c) => c.path === path);

beforeEach(() => {
  vi.clearAllMocks();
  nav.replace.mockReset();
  sessionStorage.clear();
  forgetReceipt();
  calls.length = 0;
  answers = { '/bff/sharing-proposals': () => Response.json({ proposal: PROPOSAL }) };
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    calls.push({ path, body });
    return answers[path]?.(body) ?? new Response(null, { status: 500 });
  });
});

const oneCash = (over: Partial<SharingProposal> = {}): SharingProposal => ({
  ...PROPOSAL,
  means: [
    {
      lines: PROPOSAL.lines.map((l) => ({ installmentId: l.installment.id, amount: l.amount })),
      credit: '0.000',
    },
  ],
  ...over,
});

function form(
  over: Partial<FamilyAccount> = {},
  { isLead = false, locale = 'fr' as 'fr' | 'ar', record = vi.fn(), spendCredit = vi.fn() } = {},
) {
  record.mockResolvedValue({ ok: true, paymentId: PAYMENT });
  const view = (a: FamilyAccount) => (
    <NewPaymentForm
      tenantId="t1"
      account={a}
      today={TODAY}
      isLead={isLead}
      canOpenTaxId={isLead}
      actions={{ record, spendCredit }}
    />
  );
  return { ...renderWithIntl(view(account(over)), locale), record, spendCredit };
}
const amountField = () => screen.getByTestId('m0-amount');

describe('Nouveau paiement (F-105 screen 2)', () => {
  it('usual case: type the amount, see the sharing, press Enter (AC-6, AC-7)', async () => {
    answers['/bff/sharing-proposals'] = () => Response.json({ proposal: oneCash() });
    const { record } = form();
    expect(amountField()).toHaveFocus();
    expect(screen.getByTestId('payer')).toHaveTextContent('Sami Ben Salah (Père)');
    await userEvent.type(amountField(), '622');
    expect(plain(screen.getByTestId('payment-save'))).toBe('Enregistrer : 622,000 DT');
    const rows = await screen.findAllByTestId('sharing-row');
    expect(rows.map(plain)).toEqual([
      'octobre · MeriemScolarité · sur 280,000212,000',
      'octobre · YassineScolarité + Cantine342,000',
      'novembre · MeriemScolarité · sur 280,00068,000',
    ]);
    expect(plain(screen.getByTestId('sum-left'))).toBe('622,000 → 0,000');
    await userEvent.type(amountField(), '{Enter}');
    await waitFor(() => expect(record).toHaveBeenCalledTimes(1));
    expect(record.mock.calls[0][0]).toMatchObject({
      tenantId: 't1',
      establishmentId: E1,
      familyId: FAMILY,
      paymentDate: TODAY,
      confirmPossibleDuplicate: false,
      means: [{ method: 'CASH', amount: '622.000' }],
      sharing: PROPOSAL.lines.map((l) => ({
        installmentId: l.installment.id,
        amount: l.amount,
        left: l.installment.left,
      })),
    });
    expect(nav.replace).toHaveBeenCalledWith(`/payments/${E1}/${PAYMENT}/saved`);
  });

  it('the months fill in with what the typed amount pays, and say what stays late', async () => {
    answers['/bff/sharing-proposals'] = () =>
      Response.json({
        proposal: {
          ...PROPOSAL,
          lines: [
            { installment: OCTOBER_M, amount: '212.000' },
            { installment: OCTOBER_Y, amount: '100.000' },
          ],
        },
      });
    form();
    const [meriem, yassine] = screen.getAllByTestId('year-strip');
    expect(plain(screen.getByTestId('payment-late'))).toBe('En retard aujourd’hui : 622,000 DT');
    expect(plain(meriem)).toContain('octobre 2026 : En retard, reste 212,000 sur 212,000');
    await userEvent.type(amountField(), '312');
    await waitFor(() =>
      expect(plain(meriem)).toContain('octobre 2026 : Réglé par ce paiement, 212,000'),
    );
    expect(plain(yassine)).toContain('octobre 2026 : En retard, reste 242,000 sur 342,000');
    expect(plain(screen.getByTestId('payment-late'))).toBe(
      'En retard après ce paiement : 310,000 DT',
    );
  });

  it('"Dû à ce jour" fills the field; Enter before the answer waits for it', async () => {
    answers['/bff/sharing-proposals'] = () => Response.json({ proposal: oneCash() });
    const { record } = form();
    await userEvent.click(screen.getByTestId('due-today'));
    expect(amountField()).toHaveValue('622,000');
    fireEvent.submit(amountField().closest('form')!);
    await waitFor(() => expect(record).toHaveBeenCalledTimes(1));
    // Asked at once by Enter, not a second time by the pause of the typing.
    expect(callsTo('/bff/sharing-proposals')).toHaveLength(1);
  });

  it('AC-10: money that becomes credit is on the screen before it is saved', async () => {
    const credit = oneCash({ total: '700.000', credit: '78.000' });
    answers['/bff/sharing-proposals'] = () => Response.json({ proposal: credit });
    const { record } = form();
    fireEvent.change(amountField(), { target: { value: '700' } });
    fireEvent.submit(amountField().closest('form')!);
    expect(await screen.findByTestId('check-credit')).toBeVisible();
    expect(plain(screen.getByTestId('sum-credit'))).toBe('78,000');
    expect(record).not.toHaveBeenCalled();
    fireEvent.submit(amountField().closest('form')!);
    await waitFor(() => expect(record).toHaveBeenCalledTimes(1));
  });

  it('AC-9: says under each cheque what it covers, and under the cash what it pays', async () => {
    form();
    await userEvent.type(amountField(), '300');
    await userEvent.click(screen.getByTestId('add-CHEQUE'));
    const cheque = screen.getByRole('group', { name: 'Chèque' });
    await waitFor(() => expect(within(cheque).getByLabelText('Montant')).toHaveFocus());
    await userEvent.type(within(cheque).getByLabelText('Montant'), '322');
    await waitFor(() =>
      expect(plain(within(cheque).getByTestId('means-cover'))).toBe(
        'Couvre : octobre (Yassine 254,000), novembre (Meriem 68,000)',
      ),
    );
    expect(plain(screen.getByTestId('means-cash'))).toContain(
      'Paie : octobre (Meriem 212,000, Yassine 88,000)',
    );
    // The next one: same bank, next month; amount and number stay empty.
    await userEvent.type(within(cheque).getByLabelText('Banque'), 'BIAT');
    await userEvent.tab();
    fireEvent.change(within(cheque).getByLabelText('Date'), { target: { value: '2027-01-05' } });
    await userEvent.click(screen.getByRole('button', { name: /Ajouter un autre chèque/ }));
    const second = screen.getByRole('group', { name: 'Chèque 2' });
    expect(within(second).getByLabelText('Banque')).toHaveValue('BIAT');
    expect(within(second).getByLabelText('Date')).toHaveValue('05/02/2027');
    expect(within(second).getByLabelText('Montant')).toHaveValue('');
    await userEvent.click(screen.getByRole('button', { name: 'Retirer : Chèque 2' }));
    expect(screen.queryByRole('group', { name: 'Chèque 2' })).toBeNull();
  });

  it('wrong fields: a message next to each, the focus on the first one, nothing sent', async () => {
    const { record } = form();
    await userEvent.click(screen.getByTestId('add-CHEQUE'));
    await userEvent.click(screen.getByTestId('payment-save'));
    expect(screen.getByTestId('m1-amount-error')).toHaveTextContent('Écrivez un montant');
    expect(screen.getByTestId('m1-bank-error')).toHaveTextContent('Écrivez la banque.');
    expect(screen.getByTestId('m1-number-error')).toHaveTextContent('Écrivez le numéro.');
    expect(screen.getByTestId('m1-date-error')).toHaveTextContent('Choisissez une date.');
    await waitFor(() => expect(screen.getByTestId('m1-amount')).toHaveFocus());
    expect(screen.getByTestId('m1-amount')).toHaveAccessibleDescription(/Écrivez un montant/);
    expect(record).not.toHaveBeenCalled();
    await userEvent.type(screen.getByTestId('m1-bank'), 'STB');
    expect(screen.queryByTestId('m1-bank-error')).toBeNull();
  });

  it.each([
    [
      false,
      'Date trop ancienne pour votre rôle. Première date possible : 16/12/2026. Demandez au directeur.',
    ],
    [true, 'Date trop ancienne pour votre rôle. Première date possible : 16/12/2026.'],
  ])('AC-11: date refused (OWNER or DIRECTOR: %s)', async (isLead, text) => {
    form({}, { isLead });
    await userEvent.type(amountField(), '10');
    fireEvent.change(screen.getByTestId('payment-date'), { target: { value: '2026-12-10' } });
    await userEvent.click(screen.getByTestId('payment-save'));
    expect(plain(screen.getByTestId('payment-date-error'))).toBe(text);
    fireEvent.change(screen.getByTestId('payment-date'), { target: { value: '2026-12-24' } });
    await userEvent.click(screen.getByTestId('payment-save'));
    expect(screen.getByTestId('payment-date-error')).toHaveTextContent('dans le futur');
  });

  it('AC-7, AC-8: the sharing changed by hand, too high, then back to the proposal', async () => {
    answers['/bff/sharing-proposals'] = () => Response.json({ proposal: oneCash() });
    const { record } = form();
    await userEvent.type(amountField(), '622');
    await screen.findAllByTestId('sharing-row');
    await userEvent.click(screen.getByTestId('sharing-edit'));
    const [first] = screen.getAllByTestId('share-input');
    expect(first).toHaveValue('212,000');
    await userEvent.clear(first);
    await userEvent.type(first, '250');
    await userEvent.click(screen.getByTestId('payment-save'));
    expect(screen.getByTestId(`share-${OCTOBER_M.id}-error`)).toHaveTextContent(
      'Plus que le reste de cette échéance.',
    );
    expect(screen.getByTestId('sharing-error')).toHaveTextContent('Baissez une ligne');
    expect(plain(screen.getByTestId('sum-over'))).toBe('38,000');
    await userEvent.clear(first);
    await userEvent.type(first, '200,5');
    expect(plain(screen.getByTestId('sum-credit'))).toBe('11,500');
    await userEvent.click(screen.getByTestId('payment-save'));
    await waitFor(() => expect(record).toHaveBeenCalledTimes(1));
    expect(record.mock.calls[0][0].sharing[0]).toEqual({
      installmentId: OCTOBER_M.id,
      amount: '200.500',
      left: '212.000',
    });
    await userEvent.click(screen.getByTestId('sharing-reset'));
    expect(screen.queryByTestId('share-input')).toBeNull();
  });

  it('AC-14: a possible duplicate asks; the same request goes again with the confirmation', async () => {
    const found: PossibleDuplicate = {
      reason: 'SAME_CHEQUE',
      paymentId: PAYMENT,
      receipt: { academicYearLabel: '2026-2027', number: 42 },
      family: account().family,
      total: '622.000',
      recordedAt: '2026-12-23T08:20:00Z',
      recordedBy: SECRETARY,
    };
    const { record } = form();
    record.mockResolvedValueOnce({
      ok: false,
      code: 'payment.possibleDuplicate',
      duplicate: found,
    });
    await userEvent.type(amountField(), '622');
    await screen.findAllByTestId('sharing-row');
    await userEvent.click(screen.getByTestId('payment-save'));
    const dialog = await screen.findByTestId('possible-duplicate');
    expect(plain(dialog)).toContain(
      'Famille Ben Salah, 2026-2027 / 00042, 622,000 DT, 23/12/2026 09:20, Hela Zouari',
    );
    // The careful choice has the focus.
    await waitFor(() => expect(screen.getByTestId('duplicate-back')).toHaveFocus());
    await userEvent.click(screen.getByTestId('duplicate-confirm'));
    await waitFor(() => expect(record).toHaveBeenCalledTimes(2));
    const [[first], [second]] = record.mock.calls;
    expect(second).toEqual({ ...first, confirmPossibleDuplicate: true });
  });

  it('AC-13: a lost answer keeps the form and the key; an older payment is not hidden', async () => {
    const { record } = form();
    record.mockRejectedValueOnce(new Error('Failed to fetch'));
    await userEvent.type(amountField(), '622');
    await screen.findAllByTestId('sharing-row');
    await userEvent.click(screen.getByTestId('payment-save'));
    expect(await screen.findByTestId('payment-no-answer')).toHaveTextContent(
      'ne sera pas enregistré deux fois',
    );
    expect(amountField()).toHaveValue('622');
    record.mockResolvedValueOnce({ ok: false, code: 'payment.keyReused' });
    await userEvent.click(screen.getByTestId('payment-save'));
    expect(await screen.findByTestId('payment-error')).toHaveTextContent('Vérifiez d’abord');
    const keys = record.mock.calls.map(([input]) => input.idempotencyKey);
    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(new Set(keys).size).toBe(1);
  });

  it('a double click sends one request', async () => {
    const { record } = form();
    let answer: (value: unknown) => void = () => {};
    record.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    await userEvent.type(amountField(), '622');
    await screen.findAllByTestId('sharing-row');
    await userEvent.dblClick(screen.getByTestId('payment-save'));
    expect(screen.getByTestId('payment-save')).toBeDisabled();
    await act(async () => answer({ ok: true, paymentId: PAYMENT }));
    expect(record).toHaveBeenCalledTimes(1);
  });

  it('AC-15: changed by someone else: a new proposal is read before saving again', async () => {
    const { record } = form();
    record.mockResolvedValueOnce({ ok: false, code: 'resource.conflict' });
    await userEvent.type(amountField(), '622');
    await screen.findAllByTestId('sharing-row');
    const before = callsTo('/bff/sharing-proposals').length;
    await userEvent.click(screen.getByTestId('payment-save'));
    expect(await screen.findByTestId('payment-conflict')).toHaveTextContent(
      'Rien n’a été enregistré deux fois.',
    );
    expect(nav.refresh).toHaveBeenCalled();
    expect(amountField()).toHaveValue('622');
    await waitFor(() => expect(callsTo('/bff/sharing-proposals').length).toBe(before + 1));
    await userEvent.click(screen.getByTestId('payment-save'));
    await waitFor(() => expect(record).toHaveBeenCalledTimes(2));
    expect(record.mock.calls[1][0].idempotencyKey).toBe(record.mock.calls[0][0].idempotencyKey);
  });

  it('nothing to pay, plan not active, former student, tax ID missing (AC-2, AC-10, AC-51)', () => {
    const nothing = { ...BALANCE, left: '0.000' };
    const { unmount } = form({ balance: nothing, installments: [], dueToday: '0.000' });
    expect(screen.getByTestId('nothing-to-pay')).toBeVisible();
    expect(screen.queryByTestId('due-today')).toBeNull();
    expect(screen.queryByTestId('sharing-edit')).toBeNull();
    unmount();

    const inactive = form({
      balance: nothing,
      installments: [],
      inactivePlanYears: ['2027-2028'],
      receiptWarnings: ['TAX_ID_MISSING'],
    });
    expect(plain(screen.getByTestId('plan-not-active'))).toContain('Inscription 2027-2028');
    expect(screen.queryByTestId('nothing-to-pay')).toBeNull();
    // Only the OWNER may open the setting.
    expect(within(screen.getByTestId('tax-id-missing')).queryByRole('link')).toBeNull();
    inactive.unmount();

    const { family } = account();
    form({ former: true, family: { ...family, visible: false, lastNameFr: null } });
    expect(plain(screen.getByTestId('payment-family'))).toContain(
      'Meriem Ben Salah, Yassine Ben SalahAncien élève',
    );
    expect(screen.queryByText(/Famille/)).toBeNull();
  });

  it('a suspended organization reads but does not record', () => {
    form({ allowedActions: [] });
    expect(screen.queryByTestId('payment-save')).toBeNull();
    expect(screen.getByTestId('payment-closed')).toBeVisible();
  });

  it('AC-25: uses the credit with the lines of the preview, and says it is not a receipt', async () => {
    const effect: PaymentEffect = {
      balanceBefore: BALANCE,
      balanceAfter: { ...BALANCE, left: '522.000' },
      dueAgain: [],
      pays: [{ installment: OCTOBER_M, amount: '100.000' }],
      blockedBy: null,
    };
    answers['/bff/payment-effects'] = () => Response.json(effect);
    const { spendCredit } = form({
      balance: { ...BALANCE, credit: '100.000', refundableCredit: '100.000' },
      allowedActions: ['RECORD_PAYMENT', 'USE_CREDIT'],
    });
    spendCredit.mockResolvedValue({ ok: true });
    await userEvent.click(screen.getByTestId('use-credit-open'));
    const dialog = await screen.findByTestId('use-credit');
    expect(screen.getByTestId('credit-amount')).toHaveValue('100,000');
    expect(dialog).toHaveTextContent('Pas de nouveau reçu');
    expect(plain(await within(dialog).findByTestId('effect-lines'))).toContain('octobre · Meriem');
    await userEvent.clear(screen.getByTestId('credit-amount'));
    await userEvent.type(screen.getByTestId('credit-amount'), '100,001');
    await userEvent.click(screen.getByTestId('use-credit-save'));
    expect(screen.getByTestId('credit-amount-error')).toHaveTextContent('Plus que l’avoir');
    await userEvent.clear(screen.getByTestId('credit-amount'));
    await userEvent.type(screen.getByTestId('credit-amount'), '100');
    await waitFor(() => expect(screen.getByTestId('use-credit-save')).toBeEnabled());
    await userEvent.click(screen.getByTestId('use-credit-save'));
    await waitFor(() => expect(spendCredit).toHaveBeenCalledTimes(1));
    expect(spendCredit.mock.calls[0][0].sharing).toEqual([
      { installmentId: OCTOBER_M.id, amount: '100.000', left: '212.000' },
    ]);
    await waitFor(() => expect(screen.queryByTestId('use-credit')).toBeNull());
  });

  it('leaving with an amount typed asks first (choice 13)', async () => {
    form();
    const link = screen.getByTestId('other-family');
    const followed = vi.fn((e: Event) => e.preventDefault());
    link.addEventListener('click', followed);
    await userEvent.click(link);
    expect(followed).toHaveBeenCalledTimes(1);
    await userEvent.type(amountField(), '5');
    await userEvent.click(link);
    expect(followed).toHaveBeenCalledTimes(1);
    expect(await screen.findByTestId('leave-page')).toHaveTextContent('Quitter sans enregistrer ?');
    await userEvent.click(screen.getByTestId('leave-page-stay'));
    expect(amountField()).toHaveValue('5');
    await userEvent.click(link);
    await userEvent.click(await screen.findByTestId('leave-page-confirm'));
    expect(followed).toHaveBeenCalledTimes(2);
  });

  it('Arabic: right to left, amounts left to right, names in Arabic (AC-60)', async () => {
    form({}, { locale: 'ar' });
    expect(screen.getByTestId('root')).toHaveAttribute('dir', 'rtl');
    expect(screen.getByTestId('new-payment-title')).toHaveTextContent('دفع جديد');
    expect(plain(screen.getByTestId('payment-family'))).toContain('عائلة بن صالح');
    expect(plain(screen.getByTestId('family-left'))).toBe('622,000 د.ت');
    expect(amountField()).toHaveAttribute('dir', 'ltr');
    await userEvent.type(amountField(), '622');
    const [first] = await screen.findAllByTestId('sharing-row');
    expect(plain(first)).toContain('أكتوبر · مريم');
    expect(plain(screen.getByTestId('payment-save'))).toBe('تسجيل: 622,000 د.ت');
  });
});

describe('After saving (screen 3)', () => {
  it('the focus is on "Imprimer" of the language of the page; no receipt is asked yet', () => {
    renderWithIntl(<SavedView payment={payment()} isLead={false} canOpenTaxId={false} />);
    expect(screen.getByTestId('print-fr')).toHaveFocus();
    expect(plain(screen.getByTestId('saved-title'))).toBe('Paiement enregistré : 1 522,000 DT');
    expect(plain(screen.getByTestId('saved-receipt'))).toContain('Reçu n° 2026-2027 / 00042');
    expect(screen.queryByTestId('saved-credit')).toBeNull();
    expect(callsTo('/bff/receipt-prints')).toHaveLength(0);
  });

  it('AC-52: without an Arabic name, says so; only a lead gets the link', () => {
    const p = payment({
      receipt: { ...payment().receipt, arabicAvailable: false },
      receiptWarnings: ['ARABIC_NAME_MISSING', 'TAX_ID_MISSING'],
    });
    const { unmount } = renderWithIntl(
      <SavedView payment={p} isLead={false} canOpenTaxId={false} />,
      'ar',
    );
    expect(screen.getByTestId('print-ar')).toHaveFocus();
    expect(screen.getByTestId('arabic-missing')).toHaveTextContent('اطلبوا من المدير');
    unmount();
    renderWithIntl(<SavedView payment={p} isLead canOpenTaxId />);
    expect(within(screen.getByTestId('arabic-missing')).getByRole('link')).toHaveAttribute(
      'href',
      `/settings/establishments/${E1}`,
    );
    expect(within(screen.getByTestId('tax-id-missing')).getByRole('link')).toHaveAttribute(
      'href',
      '/settings/organization',
    );
  });
});

// ------------------------------------------------------------------ payment page and dialogs

const effectOf = (over: Partial<PaymentEffect> = {}): PaymentEffect => ({
  balanceBefore: BALANCE,
  balanceAfter: { ...BALANCE, covered: '78.000', left: '1244.000' },
  dueAgain: [
    { installment: { ...OCTOBER_M, label: 'LATE' }, amount: '212.000' },
    { installment: { ...OCTOBER_Y, label: 'PARTIAL' }, amount: '50.000' },
  ],
  pays: [],
  blockedBy: null,
  ...over,
});

function page(
  over: Partial<Payment> = {},
  { readOnly = false, locale = 'fr' as 'fr' | 'ar' } = {},
) {
  const action = () => vi.fn().mockResolvedValue({ ok: true });
  const actions = {
    cancel: action(),
    clear: action(),
    reject: action(),
    return: action(),
    putBack: action(),
    deposit: action(),
    undoDeposit: action(),
    undoCredit: action(),
    refund: action(),
    cancelRefund: action(),
  } satisfies PaymentActions;
  renderWithIntl(
    <PaymentView tenantId="t1" payment={payment(over)} readOnly={readOnly} actions={actions} />,
    locale,
  );
  return actions;
}

describe('Payment page (screen 4)', () => {
  beforeEach(() => {
    answers['/bff/payment-effects'] = () => Response.json(effectOf());
  });

  it('shows means, sharing, people and history; the buttons come from the API', () => {
    page();
    expect(screen.getByTestId('payment-status')).toHaveTextContent('À encaisser');
    expect(plain(screen.getAllByTestId('means')[1])).toContain(
      'Chèque BIAT n° 1204581 du 05/10/2026622,000Reçu, à l’école',
    );
    expect(screen.getByRole('button', { name: 'Rejeté : Chèque 1204581' })).toBeVisible();
    expect(plain(screen.getByTestId('payment-people'))).toBe(
      'Payé par Sami Ben Salah le 20/09/2026 · reçu par Hela Zouari',
    );
    expect(plain(screen.getByTestId('payment-history'))).toContain('20/09/2026 10:30');
  });

  it('F-106 AC-21, AC-28: taken to the bank from here, with its date and who marked it', async () => {
    const actions = page({
      means: [means({ allowedActions: ['CLEAR', 'REJECT', 'RETURN', 'DEPOSIT'] })],
      history: [{ type: 'CHEQUE_DEPOSITED', at: '2026-12-21T09:30:00Z', by: DIRECTOR }],
    });
    expect(plain(screen.getByTestId('payment-history'))).toContain('Karim Mansour');
    await userEvent.click(screen.getByTestId('means-DEPOSIT'));
    await userEvent.click(await screen.findByRole('button', { name: 'Confirmer' }));
    await waitFor(() =>
      expect(actions.deposit).toHaveBeenCalledWith(
        expect.objectContaining({ cheques: [{ id: means().id, version: 4 }], date: TODAY }),
      ),
    );
  });

  it('F-106 AC-23, AC-24: at the bank: its date is said, and cleared is not before it', async () => {
    const actions = page({
      means: [
        means({
          depositedOn: '2026-12-20',
          allowedActions: ['CLEAR', 'REJECT', 'RETURN', 'UNDO_DEPOSIT'],
        }),
      ],
    });
    expect(screen.getByTestId('means-status')).toHaveTextContent('Remis à la banque');
    await userEvent.click(screen.getByTestId('means-CLEAR'));
    fireEvent.change(await screen.findByLabelText(/Date/), { target: { value: '2026-12-19' } });
    await waitFor(() => expect(screen.getByTestId('clear-means-save')).toBeEnabled());
    await userEvent.click(screen.getByTestId('clear-means-save'));
    expect(actions.clear).not.toHaveBeenCalled();
    expect(plain(screen.getByTestId('clear-means'))).toContain('avant le 20/12/2026');
  });

  it('a SECRETARY has no money action; nor anybody in a suspended organization', () => {
    page({ allowedActions: [], means: [means({ allowedActions: [] })] });
    expect(screen.queryByTestId('payment-cancel')).toBeNull();
    expect(screen.queryByTestId('means-CLEAR')).toBeNull();
    expect(screen.getByTestId('print-fr')).toBeVisible();
  });
  it('suspended: no action at all', () => {
    page({}, { readOnly: true });
    expect(screen.queryByTestId('payment-cancel')).toBeNull();
    expect(screen.queryByTestId('means-REJECT')).toBeNull();
  });

  it('suspended: the receipt cannot be printed, because printing writes; the reason is said', () => {
    page({}, { readOnly: true });
    expect(screen.getByTestId('print-fr')).toBeDisabled();
    expect(screen.getByTestId('print-ar')).toHaveAccessibleDescription(
      /Votre organisation est suspendue/,
    );
  });

  it('AC-20: rejects with a date and a reason, after what is due again with its label', async () => {
    const actions = page();
    await userEvent.click(screen.getByTestId('means-REJECT'));
    const dialog = await screen.findByTestId('reject-means');
    const again = await within(dialog).findByTestId('effect-lines');
    expect(again).toHaveTextContent('Échéances de nouveau dues');
    expect(within(again).getAllByTestId('installment-label').map(plain)).toEqual([
      'En retard',
      'Partiel',
    ]);
    expect(plain(screen.getByTestId('effect-paid'))).toBe('900,000 sans changement');
    expect(plain(screen.getByTestId('effect-left'))).toBe('622,000 → 1 244,000');
    expect(callsTo('/bff/payment-effects')[0].body).toMatchObject({
      establishmentId: E1,
      request: { action: 'REJECT_MEANS' },
    });
    await userEvent.click(screen.getByTestId('reject-means-save'));
    expect(screen.getByTestId('reject-reason-error')).toHaveTextContent('Choisissez un motif.');
    await choose(screen.getByTestId('reject-reason'), 'ACCOUNT_CLOSED');
    fireEvent.change(screen.getByTestId('means-date'), { target: { value: '2026-09-19' } });
    await userEvent.click(screen.getByTestId('reject-means-save'));
    expect(plain(screen.getByTestId('means-date-error'))).toContain('20/09/2026');
    fireEvent.change(screen.getByTestId('means-date'), { target: { value: '2026-10-08' } });
    await userEvent.click(screen.getByTestId('reject-means-save'));
    await waitFor(() => expect(actions.reject).toHaveBeenCalledTimes(1));
    expect(actions.reject.mock.calls[0][0]).toMatchObject({
      version: 4,
      date: '2026-10-08',
      reason: 'ACCOUNT_CLOSED',
    });
    await waitFor(() => expect(screen.queryByTestId('reject-means')).toBeNull());
    expect(screen.getByTestId('done-status')).toHaveTextContent('Enregistré.');
  });

  it('a dialog with changes asks before closing; the way out is "Fermer"', async () => {
    const actions = page();
    await userEvent.click(screen.getByTestId('payment-cancel'));
    const dialog = await screen.findByTestId('cancel-payment');
    await within(dialog).findByTestId('effect-left');
    await userEvent.click(screen.getByTestId('cancel-payment-save'));
    expect(screen.getByTestId('cancel-reason-error')).toHaveTextContent('Écrivez le motif.');
    await userEvent.type(screen.getByTestId('cancel-reason'), 'Erreur');
    await userEvent.keyboard('{Escape}');
    expect(screen.getByTestId('leave-guard')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Continuer' }));
    await userEvent.click(screen.getByTestId('cancel-payment-save'));
    await waitFor(() => expect(actions.cancel).toHaveBeenCalledTimes(1));
    expect(actions.cancel.mock.calls[0][0]).toMatchObject({ version: 4, reason: 'Erreur' });
  });

  const REFUND = {
    id: 'r1',
    version: 0,
    amount: '200.000',
    method: 'CASH' as const,
    refundDate: '2026-12-23',
    reason: 'Trop versé',
    recordedAt: '2026-12-23T09:40:00Z',
    recordedBy: DIRECTOR,
    cancellation: null,
    canCancel: true,
  };

  it('AC-39: a refund blocks the cancellation; the dialog leads to it', async () => {
    answers['/bff/payment-effects'] = (body) =>
      Response.json(
        (body.request as { action: string }).action === 'CANCEL_PAYMENT'
          ? effectOf({ blockedBy: 'payment.refunded', blockingRefunds: [REFUND], dueAgain: [] })
          : effectOf({ dueAgain: [] }),
      );
    const actions = page({ refunds: [REFUND] });
    await userEvent.click(screen.getByTestId('payment-cancel'));
    expect(plain(await screen.findByTestId('cancel-refunded'))).toContain('(200,000 DT)');
    expect(screen.queryByTestId('cancel-payment-save')).toBeNull();
    await userEvent.click(screen.getByTestId('cancel-refund-first'));
    await userEvent.type(await screen.findByTestId('cancel-refund-reason'), 'Erreur');
    await waitFor(() => expect(screen.getByTestId('cancel-refund-save')).toBeEnabled());
    await userEvent.click(screen.getByTestId('cancel-refund-save'));
    await waitFor(() => expect(actions.cancelRefund).toHaveBeenCalledTimes(1));
  });

  it('AC-22: put back: refused after a refund, else what becomes credit', async () => {
    const rejected = means({
      status: 'REJECTED',
      statusDate: '2026-10-08',
      rejectionReason: 'NOT_ENOUGH_MONEY',
      allowedActions: ['PUT_BACK'],
    });
    answers['/bff/payment-effects'] = () =>
      Response.json(
        effectOf({ dueAgain: [], balanceAfter: { ...BALANCE, credit: '40.000', left: '40.000' } }),
      );
    page({ means: [rejected], status: 'MEANS_REJECTED' });
    expect(plain(screen.getByTestId('means'))).toContain(
      'le 08/10/2026 · Pas assez d’argent sur le compte',
    );
    expect(screen.getByTestId('payment-sharing')).toHaveTextContent('Ne compte plus');
    await userEvent.click(screen.getByTestId('means-PUT_BACK'));
    expect(plain(await screen.findByTestId('put-back-credit'))).toContain('40,000 DT');
  });

  it('AC-27: refunds the cashed credit only; one key for the dialog', async () => {
    answers['/bff/payment-effects'] = () => Response.json(effectOf({ dueAgain: [] }));
    const actions = page({
      allowedActions: ['CANCEL', 'REFUND_CREDIT'],
      balance: { ...BALANCE, credit: '300.000', refundableCredit: '200.000' },
    });
    await userEvent.click(screen.getByTestId('refund-open'));
    await screen.findByTestId('refund-credit');
    expect(plain(screen.getByTestId('refund-paper'))).toContain('100,000 DT viennent d’un chèque');
    const amount = screen.getByTestId('refund-amount');
    expect(amount).toHaveValue('200,000');
    await userEvent.clear(amount);
    await userEvent.type(amount, '200,001');
    await userEvent.click(screen.getByTestId('refund-credit-save'));
    expect(screen.getByTestId('refund-amount-error')).toHaveTextContent('Plus que l’avoir');
    await userEvent.clear(amount);
    await userEvent.type(amount, '150,25');
    await userEvent.type(screen.getByTestId('refund-reason'), 'Trop versé');
    actions.refund.mockResolvedValueOnce({ ok: false, code: 'server.error' });
    await waitFor(() => expect(screen.getByTestId('refund-credit-save')).toBeEnabled());
    await userEvent.click(screen.getByTestId('refund-credit-save'));
    await screen.findByTestId('fee-plan-error');
    await userEvent.click(screen.getByTestId('refund-credit-save'));
    await waitFor(() => expect(actions.refund).toHaveBeenCalledTimes(2));
    const [[first], [second]] = actions.refund.mock.calls;
    expect(first).toMatchObject({ amount: '150.250', method: 'CASH', refundDate: TODAY });
    expect(second.idempotencyKey).toBe(first.idempotencyKey);
  });

  it('AC-26, AC-38, AC-40: use of credit, cancelled by the same person', async () => {
    const line = means().lines[0];
    const use = {
      id: 'u1',
      usedAt: '2026-12-01T09:00:00Z',
      usedBy: SECRETARY,
      canUndo: true,
      lines: [{ ...line, periodKey: '2026-12', dueDate: '2026-12-05' }],
    };
    const actions = page({ means: [means({ creditUses: [use] })] });
    expect(plain(screen.getByTestId('credit-use'))).toContain('Avoir utilisé le 01/12/2026');
    await userEvent.click(screen.getByTestId('credit-undo'));
    await waitFor(() => expect(screen.getByTestId('undo-credit-save')).toBeEnabled());
    await userEvent.click(screen.getByTestId('undo-credit-save'));
    await waitFor(() => expect(actions.undoCredit).toHaveBeenCalledTimes(1));
  });

  it('cancelled, in Arabic: who, when, why; the amounts are struck', () => {
    page(
      {
        status: 'CANCELLED',
        allowedActions: [],
        cancellation: {
          cancelledAt: '2026-12-23T08:20:00Z',
          cancelledBy: DIRECTOR,
          reason: 'خطأ',
          samePerson: true,
        },
        means: [means({ allowedActions: [], lines: [{ ...means().lines[0], live: false }] })],
      },
      { locale: 'ar' },
    );
    const note = plain(screen.getByTestId('payment-cancelled'));
    expect(note).toContain('دفع ملغى في 23/12/2026 من طرف Karim Mansour. السبب: خطأ.');
    expect(note).toContain('سجّله نفس الشخص.');
    expect(screen.getByTestId('sharing-row').querySelector('s')).not.toBeNull();
  });
});

// ------------------------------------------------------------------ receipt

describe('Receipt (screen 6)', () => {
  const pdf = (copy: string) =>
    new Response('%PDF', {
      headers: { 'Content-Type': 'application/pdf', 'X-Receipt-Copy': copy },
    });
  const ref = { establishmentId: E1, paymentId: PAYMENT };
  const view = (over: Partial<Payment> = {}, language: 'fr' | 'ar' = 'fr', render = vi.fn()) => {
    render.mockResolvedValue(['blob:page-1']);
    const { id, establishment, receipt, receiptWarnings } = payment(over);
    renderWithIntl(
      <ReceiptView
        payment={{ id, establishment, receipt, receiptWarnings }}
        language={language}
        isLead={false}
        canOpenTaxId={false}
        render={render}
      />,
    );
    return render;
  };
  beforeEach(() => {
    let opened = false;
    answers['/bff/receipt-prints'] = () => {
      const res = pdf(opened ? 'DUPLICATE' : 'ORIGINAL');
      opened = true;
      return res;
    };
    vi.stubGlobal('print', vi.fn());
    URL.revokeObjectURL ??= () => {};
  });
  const prints = () => callsTo('/bff/receipt-prints');

  it('AC-49: showing the page asks for nothing; one click asks once; printing asks nothing', async () => {
    view();
    expect(screen.getByTestId('receipt-closed')).toBeVisible();
    expect(prints()).toHaveLength(0);
    await userEvent.dblClick(screen.getByTestId('receipt-open'));
    expect(await screen.findByTestId('receipt-copy')).toHaveTextContent('c’est l’original');
    expect(prints()).toHaveLength(1);
    expect(prints()[0].body).toEqual({ ...ref, language: 'fr' });
    expect(within(screen.getByTestId('receipt-paper')).getByRole('img')).toHaveAccessibleName(
      /Reçu .*00042.*, page 1/,
    );
    await userEvent.click(screen.getByTestId('receipt-print'));
    expect(window.print).toHaveBeenCalledTimes(1);
    expect(prints()).toHaveLength(1);
    // The paper is beside the app: the only thing printed.
    expect(document.querySelectorAll('body > [data-receipt-print] img')).toHaveLength(1);
  });

  it('opened by the button of the payment, then in Arabic: a duplicate', async () => {
    await openReceipt({ ...ref, language: 'fr' });
    view();
    expect(await screen.findByTestId('receipt-paper')).toBeVisible();
    expect(prints()).toHaveLength(1);
    await userEvent.click(screen.getByTestId('receipt-ar'));
    expect(prints()[1].body).toEqual({ ...ref, language: 'ar' });
    expect(nav.push).toHaveBeenCalledWith(`/payments/${E1}/${PAYMENT}/receipt?language=ar`);
  });

  it('AC-52: Arabic without the name of the school: refused, nothing asked', async () => {
    view({ receipt: { ...payment().receipt, arabicAvailable: false } }, 'ar');
    expect(screen.getByTestId('receipt-no-arabic')).toHaveTextContent('Demandez au directeur');
    expect(screen.queryByTestId('receipt-print')).toBeNull();
    expect(prints()).toHaveLength(0);
    await userEvent.click(screen.getByTestId('receipt-fr'));
    expect(prints()).toHaveLength(1);
  });

  const paper = (over: Partial<Payment>) => {
    const { id, establishment, receipt, receiptWarnings } = payment();
    return renderWithIntl(
      <ReceiptView
        payment={{ id, establishment, receipt, receiptWarnings }}
        paper={paperOf(payment(over))}
        language="fr"
        isLead={false}
        canOpenTaxId={false}
        render={vi.fn().mockResolvedValue(['blob:page-1'])}
      />,
    );
  };
  const printed = async () => {
    await userEvent.click(screen.getByTestId('print-fr'));
    await waitFor(() => expect(prints()).toHaveLength(1));
    await act(async () => {});
  };

  it('a second click on the button of the payment shows the same paper, not a duplicate', async () => {
    renderWithIntl(<SavedView payment={payment()} isLead={false} canOpenTaxId={false} />);
    await printed();
    await userEvent.click(screen.getByTestId('print-fr'));
    expect(nav.push).toHaveBeenCalledTimes(2);
    expect(prints()).toHaveLength(1);
  });

  it('AC-50: after a cancellation here, Back does not show the old paper', async () => {
    answers['/bff/payment-effects'] = () => Response.json(effectOf());
    page();
    await printed();
    await userEvent.click(screen.getByTestId('payment-cancel'));
    await userEvent.type(await screen.findByTestId('cancel-reason'), 'Erreur');
    await waitFor(() => expect(screen.getByTestId('cancel-payment-save')).toBeEnabled());
    await userEvent.click(screen.getByTestId('cancel-payment-save'));
    await waitFor(() => expect(screen.queryByTestId('cancel-payment')).toBeNull());
    // Even with the data of before.
    paper({});
    expect(screen.getByTestId('receipt-closed')).toBeVisible();
    expect(prints()).toHaveLength(1);
  });

  it('AC-50: a cheque rejected by somebody else: the old paper is not shown either', async () => {
    const saved = renderWithIntl(
      <SavedView payment={payment()} isLead={false} canOpenTaxId={false} />,
    );
    await printed();
    saved.unmount();
    // A use of credit changes the payment, not its paper.
    const same = paper({ version: 9 });
    expect(await screen.findByTestId('receipt-paper')).toBeVisible();
    same.unmount();
    paper({ means: [payment().means[0], means({ status: 'REJECTED' })] });
    expect(screen.getByTestId('receipt-closed')).toBeVisible();
  });

  it('suspended: nothing asks for a PDF; the reason is on the page', () => {
    const { id, establishment, receipt, receiptWarnings } = payment();
    renderWithIntl(
      <ReceiptView
        payment={{ id, establishment, receipt, receiptWarnings }}
        language="fr"
        isLead={false}
        canOpenTaxId={false}
        readOnly
      />,
      'ar',
    );
    expect(screen.getByTestId('receipt-open')).toBeDisabled();
    expect(screen.getByTestId('receipt-ar')).toBeDisabled();
    expect(screen.getByTestId('suspended-reason')).toHaveTextContent('مؤسستك معلّقة');
  });

  it('a failure says so and waits for a click', async () => {
    answers['/bff/receipt-prints'] = () =>
      Response.json({ status: 403, code: 'organization.suspended' }, { status: 403 });
    view();
    await userEvent.click(screen.getByTestId('receipt-open'));
    expect(await screen.findByTestId('receipt-failed')).toHaveTextContent('bien enregistré');
    expect(prints()).toHaveLength(1);
    await userEvent.click(screen.getByTestId('receipt-retry'));
    await waitFor(() => expect(prints()).toHaveLength(2));
  });

  it('503, too many PDFs at once: "Réessayer" is offered, nothing is asked by itself', async () => {
    answers['/bff/receipt-prints'] = () =>
      Response.json({ status: 503, code: 'server.error' }, { status: 503 });
    view();
    await userEvent.click(screen.getByTestId('receipt-open'));
    expect(await screen.findByTestId('receipt-error')).toHaveTextContent('Réessayez plus tard');
    await new Promise((resolve) => setTimeout(resolve, 1500));
    expect(prints()).toHaveLength(1);
    answers['/bff/receipt-prints'] = () => pdf('ORIGINAL');
    await userEvent.click(screen.getByTestId('receipt-retry'));
    expect(await screen.findByTestId('receipt-paper')).toBeVisible();
    expect(prints()).toHaveLength(2);
  });

  it('a PDF that cannot be drawn is drawn again, not asked again', async () => {
    const render = view();
    render.mockReset().mockRejectedValueOnce(new Error('x')).mockResolvedValue(['blob:page-1']);
    await userEvent.click(screen.getByTestId('receipt-open'));
    await userEvent.click(await screen.findByTestId('receipt-retry'));
    expect(await screen.findByTestId('receipt-paper')).toBeVisible();
    expect(prints()).toHaveLength(1);
  });
});

// ------------------------------------------------------------------ lists and cash desk

describe('Paiements (screen 1)', () => {
  const data = (over: Partial<PaymentPage> = {}): PaymentPage => ({
    content: [
      {
        id: PAYMENT,
        paymentDate: '2026-09-20',
        recordedAt: '2026-09-20T09:30:00Z',
        receipt: { academicYearLabel: '2026-2027', number: 42 },
        family: account().family,
        methods: [
          { method: 'CASH', count: 1 },
          { method: 'CHEQUE', count: 2 },
        ],
        status: 'MEANS_REJECTED',
        recordedBy: SECRETARY,
        total: '2222.000',
      },
    ],
    page: { number: 0, size: 25, totalElements: 1, totalPages: 1 },
    people: [SECRETARY],
    ...over,
  });
  const none = { number: 0, size: 25, totalElements: 0, totalPages: 0 };
  const list = (over: Partial<PaymentPage> = {}, filters = {}) =>
    renderWithIntl(
      <PaymentsList
        kind="payments"
        establishmentId={E1}
        filters={{ page: 0, ...filters }}
        canRecord
        data={data(over)}
      />,
    );

  it('a line: date, number, family, means, status, person, amount', () => {
    list();
    const row = plain(screen.getByTestId('payment-row'));
    for (const text of [
      '20/09/2026',
      '2026-2027 / 00042',
      'Famille Ben Salah',
      'Espèces + Chèque (2)',
      'Chèque ou traite rejeté',
      'Hela Zouari',
      '2 222,000',
    ]) {
      expect(row).toContain(text);
    }
  });

  it('filters go in the URL; a searched name does not', async () => {
    answers['/bff/payments'] = () => Response.json(data({ content: [], page: none }));
    list();
    await choose(screen.getByTestId('payments-status'), 'CANCELLED');
    expect(nav.replace).toHaveBeenCalledWith(
      `/payments?establishment=${E1}&tab=payments&status=CANCELLED`,
      expect.anything(),
    );
    nav.replace.mockClear();
    await userEvent.type(screen.getByTestId('payments-search'), 'Trabelsi');
    expect(await screen.findByTestId('payments-no-result')).toHaveTextContent('Aucun paiement');
    expect(callsTo('/bff/payments').at(-1)!.body).toEqual({
      kind: 'payments',
      establishmentId: E1,
      q: 'Trabelsi',
      page: 0,
    });
    expect(nav.replace).not.toHaveBeenCalled();
    await userEvent.click(screen.getByTestId('payments-clear'));
    expect(screen.getByTestId('payment-row')).toBeVisible();
  });

  it('"Du" is typed on a keyboard: no page for a half-typed year (AC-60)', async () => {
    list();
    const from = screen.getByTestId('payments-from');
    act(() => from.focus());
    await userEvent.type(from, '0511202');
    expect(from).toHaveValue('05/11/202');
    expect(nav.replace).not.toHaveBeenCalled();
    await userEvent.type(from, '6');
    expect(nav.replace).toHaveBeenCalledExactlyOnceWith(
      `/payments?establishment=${E1}&tab=payments&from=2026-11-05`,
      expect.anything(),
    );
    expect(from).toHaveFocus();
    expect(from).toHaveValue('05/11/2026');
  });

  it('a whole day is applied at once; two quick filters are both kept', async () => {
    list({}, { from: '2026-09-01' });
    const last = () => nav.replace.mock.lastCall![0];
    const from = screen.getByTestId('payments-from');
    act(() => from.focus());
    fireEvent.change(from, { target: { value: '2026-10-01' } });
    expect(last()).toContain('from=2026-10-01');
    const to = screen.getByTestId('payments-to');
    act(() => to.focus());
    fireEvent.change(to, { target: { value: '2026-10-31' } });
    // The page of the first filters has not come yet.
    await choose(screen.getByTestId('payments-status'), 'CASHED');
    expect(last()).toBe(
      `/payments?establishment=${E1}&tab=payments&from=2026-10-01&to=2026-10-31&status=CASHED`,
    );
    act(() => from.focus());
    fireEvent.change(from, { target: { value: '' } });
    act(() => from.blur());
    expect(last()).not.toContain('from=');
    // Half typed: the day in use comes back.
    act(() => to.focus());
    fireEvent.change(to, { target: { value: '01/01/20' } });
    act(() => to.blur());
    expect(to).toHaveValue('31/10/2026');
  });

  it('a failed search is asked again; an expired session has its own words', async () => {
    let status = 500;
    answers['/bff/payments'] = () =>
      status === 200 ? Response.json(data()) : new Response('{}', { status });
    list();
    await userEvent.type(screen.getByTestId('payments-search'), 'Ben');
    await screen.findByTestId('payments-error');
    const before = callsTo('/bff/payments').length;
    status = 200;
    fireEvent.click(within(screen.getByTestId('payments-error')).getByText('Réessayer'));
    expect(await screen.findByTestId('payment-row')).toBeVisible();
    expect(callsTo('/bff/payments')).toHaveLength(before + 1);
    status = 401;
    await userEvent.type(screen.getByTestId('payments-search'), ' Salah');
    expect(await screen.findByTestId('payments-error')).toHaveTextContent(
      'Session expirée, reconnectez-vous.',
    );
    expect(screen.queryByText('Réessayer')).toBeNull();
  });

  it('no payment yet; no result with a filter', () => {
    const { unmount } = list({ content: [], page: none });
    expect(screen.getByTestId('payments-empty')).toHaveTextContent('Aucun paiement pour le moment');
    unmount();
    list({ content: [], page: none }, { status: 'CASHED' });
    expect(screen.getByTestId('payments-no-result')).toBeVisible();
  });

  it('AC-40: cancelled by the person who recorded it, and a refund cancelled later', () => {
    const base = { paymentId: PAYMENT, at: '2026-12-23T08:20:00Z', family: account().family };
    renderWithIntl(
      <PaymentsList
        kind="reversals"
        establishmentId={E1}
        filters={{ page: 0 }}
        canRecord={false}
        data={{
          content: [
            {
              ...base,
              type: 'CANCELLED_PAYMENT',
              by: DIRECTOR,
              recordedBy: DIRECTOR,
              samePerson: true,
              amount: '800.000',
              reason: 'Montant mal saisi',
            },
            {
              ...base,
              type: 'REFUND',
              refundId: 'r1',
              by: { userId: 'gone', displayName: null },
              method: 'CASH',
              amount: '200.000',
              reason: 'Trop versé',
              refundCancelled: true,
            },
          ],
          page: { number: 0, size: 25, totalElements: 2, totalPages: 1 },
          people: [DIRECTOR],
        }}
      />,
    );
    const [cancelled, refund] = screen.getAllByTestId('reversal');
    expect(plain(cancelled)).toContain(
      '23/12/2026 · par Karim Mansour · Motif : Montant mal saisi',
    );
    expect(within(cancelled).getByTestId('same-person')).toBeVisible();
    expect(plain(refund)).toContain('Remboursement annulé ensuite');
    expect(plain(refund)).toContain('par Ancien membre du personnel');
    expect(screen.queryByTestId('payments-status')).toBeNull();
  });
});

describe('refund of money paid before MySchool (F-110)', () => {
  const REFUNDED = {
    type: 'REFUND' as const,
    paymentId: PAYMENT,
    refundId: 'r1',
    refundVersion: 3,
    fromOpeningBalance: true,
    at: '2026-12-23T08:20:00Z',
    family: account().family,
    by: DIRECTOR,
    method: 'CASH' as const,
    amount: '20.000',
    reason: 'Trop versé',
  };
  const show = (cancelling?: { tenantId: string; action: () => Promise<{ ok: true }> }) =>
    renderWithIntl(
      <PaymentsList
        kind="reversals"
        establishmentId={E1}
        filters={{ page: 0 }}
        canRecord={false}
        cancelling={cancelling as never}
        data={{
          content: [REFUNDED],
          page: { number: 0, size: 25, totalElements: 1, totalPages: 1 },
          people: [DIRECTOR],
        }}
      />,
    );

  it('has no payment to open: it is cancelled from the list, by OWNER and DIRECTOR', () => {
    const { unmount } = show();
    const line = screen.getByTestId('reversal');
    expect(plain(line)).toContain('Payé avant MySchool');
    expect(within(line).queryByRole('link')).toBeNull();
    expect(screen.queryByTestId('reversal-cancel-refund')).toBeNull();
    unmount();
    show({ tenantId: 't1', action: async () => ({ ok: true }) });
    fireEvent.click(screen.getByTestId('reversal-cancel-refund'));
    expect(screen.getByTestId('cancel-refund')).toHaveTextContent('20,000');
  });
});

describe('Caisse du jour (screen 7)', () => {
  const show = (data = desk(), day = TODAY, locale: 'fr' | 'ar' = 'fr') =>
    renderWithIntl(
      <CashDeskView establishmentId={E1} desk={data} day={day} today={TODAY} />,
      locale,
    );

  it('AC-53 to AC-55: net cash, a table per person, movements apart, own date shown', () => {
    show();
    expect(plain(screen.getByTestId('desk-net'))).toBe('490,000 DT');
    expect(plain(screen.getByTestId('desk-refunded'))).toBe('200,000');
    expect(plain(screen.getByTestId('desk-totals'))).toBe('Total1 490,0000,0000,0000,0001 490,000');
    expect(plain(screen.getByTestId('desk-other-date'))).toBe('Date du paiement : 22/12/2026');
    const movements = plain(screen.getByTestId('desk-movements'));
    expect(movements).toContain('Enregistré le 21/12/2026 · annulé par Karim Mansour');
    expect(movements).toContain('−800,000');
    expect(movements).toContain('+50,000 DT');
    expect(screen.queryByText('Lendemain')).toBeNull();
  });

  it('the day is typed on a keyboard and keeps the focus', async () => {
    function Page() {
      const [day, setDay] = useState(TODAY);
      useEffect(() => {
        nav.replace.mockImplementation((href: string) =>
          setDay(new URLSearchParams(href.split('?')[1]).get('day') ?? TODAY),
        );
      }, []);
      return <CashDeskView establishmentId={E1} desk={desk()} day={day} today={TODAY} />;
    }
    renderWithIntl(<Page />);
    act(() => screen.getByTestId('desk-day').focus());
    const type = (value: string) =>
      fireEvent.change(screen.getByTestId('desk-day'), { target: { value } });
    type('20/12/202');
    type('20/12/2026');
    expect(await screen.findByRole('link', { name: 'Lendemain' })).toBeVisible();
    expect(nav.replace).toHaveBeenCalledTimes(1);
    expect(nav.replace.mock.calls[0][0]).toContain('day=2026-12-20');
    expect(screen.getByTestId('desk-day')).toHaveFocus();
    // Tomorrow is not a day of the cash desk.
    type('24/12/2026');
    act(() => screen.getByTestId('desk-day').blur());
    expect(screen.getByTestId('desk-day')).toHaveValue('20/12/2026');
    expect(nav.replace).toHaveBeenCalledTimes(1);
  });

  it('AC-56: a SECRETARY sees their own payments and no refund', () => {
    const cash = { received: '820.000', refunded: null, cancelled: '0.000', net: '820.000' };
    show(desk({ ownOnly: true, cash, movements: [] }));
    expect(screen.getByTestId('desk-own')).toBeVisible();
    expect(screen.queryByTestId('desk-refunded')).toBeNull();
    expect(screen.getByTestId('cash-desk')).not.toHaveTextContent(/remboursement/i);
  });

  it('an empty past day, in Arabic', () => {
    show(desk({ payments: [], movements: [], people: [] }), '2026-12-20', 'ar');
    expect(screen.getByTestId('desk-empty')).toHaveTextContent('لا شيء في هذا اليوم');
    expect(screen.getByRole('link', { name: /اليوم الموالي/ })).toHaveAttribute(
      'href',
      `/payments?establishment=${E1}&tab=desk&day=2026-12-21`,
    );
  });
});
