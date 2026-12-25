import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../../test/intl';
import { account, BALANCE, E1, OCTOBER_M } from '../../../test/payment-fixtures';
import { CreditCards } from './components/FamilyMoney';
import type { FamilyAccount, FamilyBalance, PaymentEffect } from './types';

// "Rembourser l'avoir" and "Utiliser l'avoir" when the answer is lost, refused, or late (AC-13,
// AC-25, AC-27): never twice, never stuck.
const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => nav,
  Link: (props: React.ComponentProps<'a'>) => <a {...props} />,
}));
vi.mock('@/lib/dates', async (original) => {
  const real = await original<typeof import('@/lib/dates')>();
  return {
    ...real,
    todayInTunis: (now?: Date) => (now ? real.todayInTunis(now) : '2026-12-23'),
  };
});

const CREDIT: FamilyBalance = { ...BALANCE, credit: '200.000', refundableCredit: '200.000' };
const effect = (over: Partial<PaymentEffect> = {}): PaymentEffect => ({
  balanceBefore: CREDIT,
  balanceAfter: BALANCE,
  dueAgain: [],
  pays: [{ installment: OCTOBER_M, amount: '200.000' }],
  blockedBy: null,
  ...over,
});
let asked = 0;
let answer: () => PaymentEffect;
/** The refresh of the server, played by the test; `null`: no credit left. */
const page = { setAccount: (_: FamilyAccount | null): void => void _ };
const refund = vi.fn();
const spendCredit = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  sessionStorage.clear();
  asked = 0;
  answer = () => effect();
  vi.stubGlobal('fetch', async () => {
    asked++;
    return Response.json(answer());
  });
});

const withCredit = (over: Partial<FamilyAccount> = {}) =>
  account({ balance: CREDIT, allowedActions: ['RECORD_PAYMENT', 'USE_CREDIT', 'REFUND'], ...over });

function Cards({ readOnly }: { readOnly: boolean }) {
  const [a, setAccount] = useState<FamilyAccount | null>(withCredit);
  useEffect(() => {
    page.setAccount = setAccount;
  }, []);
  const establishment = { id: E1, nameFr: 'Collège', nameAr: 'المدرسة' };
  return (
    <CreditCards
      tenantId="t1"
      balances={[{ ...(a?.balance ?? BALANCE), establishment }]}
      accounts={a ? [a] : []}
      actions={{ spendCredit, refund }}
      readOnly={readOnly}
    />
  );
}
const show = (locale: 'fr' | 'ar' = 'fr', readOnly = false) =>
  renderWithIntl(<Cards readOnly={readOnly} />, locale);

const save = (id: string) => screen.getByTestId(`${id}-save`);
const click = async (id: string) => {
  await waitFor(() => expect(save(id)).toBeEnabled());
  await userEvent.click(save(id));
};
const openRefund = async (reason = 'Trop versé') => {
  await userEvent.click(screen.getByTestId('credit-refund'));
  await screen.findByTestId('refund-credit');
  await userEvent.type(screen.getByTestId('refund-reason'), reason);
};
const openUse = async () => {
  await userEvent.click(screen.getByTestId('credit-use'));
  await screen.findByTestId('use-credit');
};
const closeRefund = async () => {
  await userEvent.click(screen.getAllByRole('button', { name: 'Fermer' })[0]);
  await userEvent.click(await screen.findByTestId('leave-confirm'));
  await waitFor(() => expect(screen.queryByTestId('refund-credit')).toBeNull());
};
const typeAmount = async (value: string) => {
  await userEvent.clear(screen.getByTestId('refund-amount'));
  await userEvent.type(screen.getByTestId('refund-amount'), value);
};
const LOST = { ok: false, code: 'server.error' };
const REUSED = { ok: false, code: 'payment.keyReused' };
const keys = () => new Set(refund.mock.calls.map(([input]) => input.idempotencyKey));

describe('refund whose answer is lost', () => {
  it('may be recorded: says so, refreshes; the same content sends the same request', async () => {
    refund.mockRejectedValueOnce(new Error('Failed to fetch')).mockResolvedValue({ ok: true });
    show();
    await openRefund();
    await click('refund-credit');
    expect(await screen.findByTestId('fee-plan-error')).toHaveTextContent(
      'a peut-être été enregistrée',
    );
    expect(nav.refresh).toHaveBeenCalledTimes(1);
    // It was: no credit is left and the card is gone, but the dialog still answers.
    act(() => page.setAccount(null));
    expect(screen.queryByTestId('family-credit')).toBeNull();
    await click('refund-credit');
    await waitFor(() => expect(screen.queryByTestId('refund-credit')).toBeNull());
    const [[first], [second]] = refund.mock.calls;
    expect(second).toEqual(first);
  });

  it('the key survives the dialog and a reload; other content is refused, then told', async () => {
    refund.mockResolvedValueOnce(LOST);
    const { unmount } = show();
    await openRefund();
    await click('refund-credit');
    await screen.findByTestId('fee-plan-error');
    await closeRefund();
    unmount();

    show();
    refund.mockResolvedValue(REUSED);
    await openRefund('Autre motif');
    await click('refund-credit');
    expect(await screen.findByTestId('fee-plan-error')).toHaveTextContent('Vérifiez d’abord');
    expect(nav.refresh).toHaveBeenCalledTimes(2);
    // Known now: the same content keeps the key, content really changed gets another one.
    await click('refund-credit');
    await waitFor(() => expect(refund).toHaveBeenCalledTimes(3));
    expect(keys().size).toBe(1);
    refund.mockResolvedValue({ ok: true });
    await typeAmount('20');
    await click('refund-credit');
    await waitFor(() => expect(screen.queryByTestId('refund-credit')).toBeNull());
    expect(keys().size).toBe(2);
  });

  it('a new form after "already recorded" is a new refund, as the message says', async () => {
    refund.mockResolvedValue(REUSED);
    show();
    await openRefund();
    await click('refund-credit');
    await screen.findByTestId('fee-plan-error');
    await closeRefund();
    await openRefund();
    await click('refund-credit');
    await waitFor(() => expect(refund).toHaveBeenCalledTimes(2));
    expect(keys().size).toBe(2);
  });

  it('a refusal of the next try says nothing about the first one: the key stays', async () => {
    refund
      .mockResolvedValueOnce(LOST)
      .mockResolvedValueOnce({ ok: false, code: 'refund.exceedsCredit' })
      .mockResolvedValue({ ok: true });
    show();
    await openRefund();
    await click('refund-credit');
    await screen.findByTestId('fee-plan-error');
    await typeAmount('150');
    await click('refund-credit');
    await waitFor(() => expect(nav.refresh).toHaveBeenCalledTimes(2));
    await typeAmount('100');
    await click('refund-credit');
    await waitFor(() => expect(screen.queryByTestId('refund-credit')).toBeNull());
    expect(refund).toHaveBeenCalledTimes(3);
    expect(keys().size).toBe(1);
    // Recorded: the next refund is another one.
    await openRefund();
    await click('refund-credit');
    await waitFor(() => expect(refund).toHaveBeenCalledTimes(4));
    expect(keys().size).toBe(2);
  });

  it('is said in Arabic', async () => {
    refund.mockResolvedValueOnce(LOST);
    show('ar');
    await openRefund();
    await click('refund-credit');
    expect(await screen.findByTestId('fee-plan-error')).toHaveTextContent('ربما سُجّلت العملية');
  });
});

it('nothing closes the dialog while the request runs', async () => {
  let done: (value: unknown) => void = () => {};
  refund.mockReturnValueOnce(new Promise((resolve) => (done = resolve)));
  show();
  await openRefund();
  await click('refund-credit');
  await waitFor(() => expect(save('refund-credit')).toBeDisabled());
  await userEvent.keyboard('{Escape}');
  expect(screen.queryByTestId('leave-guard')).toBeNull();
  for (const button of screen.queryAllByRole('button', { name: 'Fermer' })) {
    expect(button).toBeDisabled();
  }
  expect(screen.getByTestId('refund-credit')).toBeVisible();
  await act(async () => done({ ok: true }));
  await waitFor(() => expect(screen.queryByTestId('refund-credit')).toBeNull());
});

describe('use of the credit', () => {
  it('a lost answer: the same lines and the same key, although the proposal changed', async () => {
    spendCredit.mockResolvedValueOnce(LOST).mockResolvedValue({ ok: true });
    show();
    await openUse();
    await waitFor(() => expect(save('use-credit')).toBeEnabled());
    answer = () => effect({ blockedBy: 'creditUse.exceedsCredit', pays: [] });
    await userEvent.click(save('use-credit'));
    expect(await screen.findByTestId('fee-plan-error')).toHaveTextContent('peut-être');
    expect(nav.refresh).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(asked).toBe(2));
    act(() => page.setAccount(null));
    await click('use-credit');
    await waitFor(() => expect(screen.queryByTestId('use-credit')).toBeNull());
    const [[first], [second]] = spendCredit.mock.calls;
    expect(second).toEqual(first);
  });

  it('after a conflict the lines are asked again, although the credit is the same', async () => {
    spendCredit
      .mockResolvedValueOnce({ ok: false, code: 'resource.conflict' })
      .mockResolvedValue({ ok: true });
    show();
    await openUse();
    await waitFor(() => expect(save('use-credit')).toBeEnabled());
    // Somebody else paid a part of October.
    answer = () =>
      effect({ pays: [{ installment: { ...OCTOBER_M, left: '112.000' }, amount: '112.000' }] });
    await userEvent.click(save('use-credit'));
    await waitFor(() => expect(asked).toBe(2));
    await click('use-credit');
    await waitFor(() => expect(spendCredit).toHaveBeenCalledTimes(2));
    expect(spendCredit.mock.calls[1][0].sharing).toEqual([
      { installmentId: OCTOBER_M.id, amount: '112.000', left: '112.000' },
    ]);
  });

  it('after a refresh with other installments the lines are asked again', async () => {
    show();
    await openUse();
    await waitFor(() => expect(asked).toBe(1));
    act(() => page.setAccount(withCredit({ installments: [{ ...OCTOBER_M, left: '1.000' }] })));
    await waitFor(() => expect(asked).toBe(2));
  });
});

it.each([
  ['use-credit', 'creditUse.exceedsCredit'],
  ['refund-credit', 'refund.exceedsCredit'],
])('%s refused by %s loads the new credit', async (id, code) => {
  spendCredit.mockResolvedValueOnce({ ok: false, code });
  refund.mockResolvedValueOnce({ ok: false, code });
  show();
  await (id === 'use-credit' ? openUse() : openRefund());
  await click(id);
  await waitFor(() => expect(nav.refresh).toHaveBeenCalledTimes(1));
});

it('a suspended organization: the buttons are disabled, with the reason', () => {
  show('fr', true);
  for (const id of ['credit-use', 'credit-refund']) {
    expect(screen.getByTestId(id)).toBeDisabled();
    expect(screen.getByTestId(id)).toHaveAccessibleDescription(/Votre organisation est suspendue/);
  }
});
