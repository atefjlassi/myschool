// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeSession } from '../../../test/auth-fixtures';
import { E1, FAMILY, FATHER, OCTOBER_M, PAYMENT } from '../../../test/payment-fixtures';
import {
  cancelPayment,
  clearMeans,
  recordPayment,
  recordRefund,
  rejectMeans,
  returnMeans,
  spendCredit,
  undoCreditUse,
} from './actions';

const auth = vi.hoisted(() => ({ requireSession: vi.fn() }));
vi.mock('@/lib/auth/get-session', () => ({
  requireSession: auth.requireSession,
  currentPath: async () => null,
  loginPath: () => '/auth/login',
}));
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw Object.assign(new Error('NEXT_REDIRECT'), { url });
  },
  unstable_rethrow: (e: unknown) => {
    if (e instanceof Error && e.message === 'NEXT_REDIRECT') throw e;
  },
}));
const cache = vi.hoisted(() => ({ revalidatePath: vi.fn() }));
vi.mock('next/cache', () => cache);
vi.mock('next-intl/server', () => ({ getLocale: async () => 'fr' }));
vi.mock('@/lib/dates', async (original) => ({
  ...(await original<typeof import('@/lib/dates')>()),
  todayInTunis: () => '2026-12-23',
}));

const fetchMock = vi.fn<typeof fetch>();
const TENANT = '0193b1c2-7a00-7000-8000-00000000000a';
const KEY = '0193b1c2-7a00-7000-8000-00000000ffff';
const MEANS = '0193b1c2-7a00-7000-8000-00000000eeee';

const problem = (status: number, code: string, extra: Record<string, unknown> = {}) =>
  Response.json(
    { type: 'about:blank', title: 'x', status, code, ...extra },
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );
const sent = async (i = 0) => {
  const request = fetchMock.mock.calls[i][0] as Request;
  const text = await request.clone().text();
  return { path: new URL(request.url).pathname, body: text ? JSON.parse(text) : null };
};

const payment = {
  tenantId: TENANT,
  establishmentId: E1,
  idempotencyKey: KEY,
  familyId: FAMILY,
  payerGuardianId: FATHER,
  paymentDate: '2026-12-23',
  means: [
    { method: 'CASH' as const, amount: '100.100' },
    {
      method: 'CHEQUE' as const,
      amount: '0.200',
      bank: ' BIAT ',
      number: '1204581',
      date: '2027-01-05',
      holderName: null,
    },
  ],
  sharing: [{ installmentId: OCTOBER_M.id, amount: '100.300', left: '212.000' }],
  confirmPossibleDuplicate: false,
};

describe('payment Server Actions (F-105)', () => {
  const logs = [vi.spyOn(console, 'warn'), vi.spyOn(console, 'error')];
  beforeEach(async () => {
    vi.stubEnv('BACKEND_URL', 'http://backend.test');
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    logs.forEach((log) => log.mockReset().mockImplementation(() => {}));
    auth.requireSession.mockResolvedValue(await makeSession({ activeTenantId: TENANT }));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('AC-13: sends the key of the form and exact amounts as text, and gives the payment back', async () => {
    fetchMock.mockResolvedValue(Response.json({ id: PAYMENT }, { status: 201 }));
    expect(await recordPayment(payment)).toEqual({ ok: true, paymentId: PAYMENT });
    const { path, body } = await sent();
    expect(path).toBe(`/api/v1/establishments/${E1}/payments`);
    expect(body.idempotencyKey).toBe(KEY);
    expect(body.means).toEqual([
      { method: 'CASH', amount: '100.100' },
      {
        method: 'CHEQUE',
        amount: '0.200',
        bank: 'BIAT',
        number: '1204581',
        date: '2027-01-05',
        holderName: null,
      },
    ]);
    expect(body.sharing).toEqual(payment.sharing);
    expect(body).not.toHaveProperty('tenantId');
    expect(body).not.toHaveProperty('establishmentId');
    expect(cache.revalidatePath).toHaveBeenCalledWith('/[locale]/payments', 'layout');
  });

  it.each([
    [
      { means: [{ method: 'CHEQUE', amount: '1.000', number: '1', date: '2027-01-05' }] },
      'means[0].bank',
    ],
    [{ means: [{ method: 'BILL_OF_EXCHANGE', amount: '1.000' }] }, 'means[0].date'],
    [{ means: [{ method: 'TRANSFER', amount: '1.000', date: '2026-12-23' }] }, 'means[0].number'],
  ])('AC-4, AC-5: a missing field stops before the API', async (over, field) => {
    const result = await recordPayment({ ...payment, ...over } as typeof payment);
    expect(result).toEqual({ ok: false, fieldErrors: { [field]: 'validation.required' } });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses a float, a future date, a form of another organization', async () => {
    const means = [{ method: 'CASH' as const, amount: 1.1 as unknown as string }];
    expect(await recordPayment({ ...payment, means })).toMatchObject({ ok: false });
    expect(await recordPayment({ ...payment, paymentDate: '2026-12-24' })).toEqual({
      ok: false,
      fieldErrors: { paymentDate: 'validation.invalid' },
    });
    expect(await recordPayment({ ...payment, tenantId: E1 })).toEqual({
      ok: false,
      code: 'tenant.changed',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('AC-14: a possible duplicate comes back with the payment it looks like', async () => {
    const duplicate = { reason: 'SAME_CHEQUE', paymentId: PAYMENT };
    fetchMock.mockResolvedValue(problem(409, 'payment.possibleDuplicate', { duplicate }));
    expect(await recordPayment(payment)).toMatchObject({
      ok: false,
      code: 'payment.possibleDuplicate',
      duplicate,
    });
    expect(cache.revalidatePath).not.toHaveBeenCalled();
  });

  it('AC-8, AC-11, AC-15: refusals keep their code and their field', async () => {
    fetchMock.mockResolvedValueOnce(problem(409, 'resource.conflict'));
    expect(await recordPayment(payment)).toMatchObject({ code: 'resource.conflict' });
    fetchMock.mockResolvedValueOnce(
      problem(400, 'request.invalid', {
        errors: [{ field: 'paymentDate', code: 'payment.dateNotAllowed' }],
      }),
    );
    expect(await recordPayment(payment)).toMatchObject({
      fieldErrors: { paymentDate: 'payment.dateNotAllowed' },
    });
    fetchMock.mockResolvedValueOnce(problem(409, 'payment.keyReused'));
    expect(await recordPayment(payment)).toMatchObject({ code: 'payment.keyReused' });
  });

  it('AC-59: no amount, cheque number or reason in the logs, whatever fails', async () => {
    fetchMock.mockResolvedValueOnce(problem(500, 'server.error'));
    expect(await recordPayment(payment)).toMatchObject({ ok: false, code: 'server.error' });
    fetchMock.mockRejectedValueOnce(new Error('connect 1204581 100.100'));
    expect(await recordPayment(payment)).toEqual({ ok: false, code: 'server.error' });
    fetchMock.mockResolvedValueOnce(problem(409, 'payment.refunded'));
    await cancelPayment({
      tenantId: TENANT,
      establishmentId: E1,
      paymentId: PAYMENT,
      version: 1,
      reason: 'secret reason',
    });
    const written = JSON.stringify(logs.flatMap((log) => log.mock.calls));
    expect(written).not.toMatch(/1204581|100\.|secret|BIAT/);
  });

  const ref = { tenantId: TENANT, establishmentId: E1, paymentId: PAYMENT, version: 4 };
  const cheque = { ...ref, paymentMeansId: MEANS };

  it('AC-19 to AC-21, AC-38: version, date and reason of each action', async () => {
    fetchMock.mockImplementation(async () => Response.json({}));
    await clearMeans({ ...cheque, date: '2026-12-23' });
    await rejectMeans({ ...cheque, date: '2026-12-22', reason: 'ACCOUNT_CLOSED' });
    await returnMeans({ ...cheque, date: '2026-12-22', reason: ' Payé en espèces ' });
    await cancelPayment({ ...ref, reason: 'Erreur' });
    const base = `/api/v1/establishments/${E1}/payments/${PAYMENT}`;
    expect(await Promise.all([0, 1, 2, 3].map(sent))).toEqual([
      { path: `${base}/means/${MEANS}/clear`, body: { version: 4, date: '2026-12-23' } },
      {
        path: `${base}/means/${MEANS}/reject`,
        body: { version: 4, date: '2026-12-22', reason: 'ACCOUNT_CLOSED' },
      },
      {
        path: `${base}/means/${MEANS}/return`,
        body: { version: 4, date: '2026-12-22', reason: 'Payé en espèces' },
      },
      { path: `${base}/cancel`, body: { version: 4, reason: 'Erreur' } },
    ]);
  });

  it('asks for a reason, 200 characters at most, and a past day', async () => {
    expect(await cancelPayment({ ...ref, reason: '  ' })).toEqual({
      ok: false,
      fieldErrors: { reason: 'validation.required' },
    });
    expect(await cancelPayment({ ...ref, reason: 'x'.repeat(201) })).toEqual({
      ok: false,
      fieldErrors: { reason: 'validation.tooLong' },
    });
    expect(await clearMeans({ ...cheque, date: '2026-12-24' })).toEqual({
      ok: false,
      fieldErrors: { date: 'validation.invalid' },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('AC-25 to AC-27: credit and refund with their own key; 403 is said, not redirected', async () => {
    fetchMock.mockImplementation(async () => Response.json({}, { status: 201 }));
    const credit = { tenantId: TENANT, establishmentId: E1, familyId: FAMILY, idempotencyKey: KEY };
    expect(await spendCredit({ ...credit, sharing: payment.sharing })).toEqual({ ok: true });
    expect(
      await recordRefund({
        ...credit,
        amount: '200.000',
        method: 'CASH',
        refundDate: '2026-12-23',
        reason: 'Trop versé',
      }),
    ).toEqual({ ok: true });
    expect((await sent(0)).body).toEqual({ idempotencyKey: KEY, sharing: payment.sharing });
    expect((await sent(1)).body).toEqual({
      idempotencyKey: KEY,
      amount: '200.000',
      method: 'CASH',
      refundDate: '2026-12-23',
      reason: 'Trop versé',
    });
    fetchMock.mockImplementation(async () => new Response(null, { status: 204 }));
    const undo = { tenantId: TENANT, establishmentId: E1, creditUseId: MEANS };
    expect(await undoCreditUse(undo)).toEqual({ ok: true });
    fetchMock.mockImplementation(async () => problem(403, 'auth.forbidden'));
    expect(await undoCreditUse(undo)).toMatchObject({ ok: false, code: 'auth.forbidden' });
  });
});
