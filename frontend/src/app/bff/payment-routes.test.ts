// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeSession, stubAuthEnv, TEST_KEY } from '../../../test/auth-fixtures';
import { E1, FAMILY, MERIEM, PAYMENT, PROPOSAL, YEAR } from '../../../test/payment-fixtures';
import { sealSession } from '@/lib/auth/session';
import { POST as findCheques } from './cheques/route';
import { POST as familyAccount } from './family-account/route';
import { POST as findFamily } from './family-accounts/route';
import { POST as gridMonth } from './grid-months/route';
import { POST as findLate } from './late-families/route';
import { POST as effect } from './payment-effects/route';
import { POST as search } from './payments/route';
import { POST as printReceipt } from './receipt-prints/route';
import { POST as propose } from './sharing-proposals/route';

vi.mock('@/lib/auth/oidc', () => ({ refreshSession: vi.fn(), isInvalidGrant: vi.fn(() => false) }));

const fetchMock = vi.fn<typeof fetch>();
const asked = () => fetchMock.mock.calls[0][0] as Request;
const problem = (status: number, code: string) =>
  Response.json({ type: 'about:blank', title: 'x', status, code }, { status });

async function request(body: unknown, { origin = 'http://localhost:3000', session = true } = {}) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', origin };
  if (session) {
    headers.cookie = `__Host-myschool_session=${await sealSession(await makeSession(), [TEST_KEY])}`;
  }
  return new NextRequest('http://localhost:3000/bff/x', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}

const receipt = { establishmentId: E1, paymentId: PAYMENT, language: 'ar' };
const proposal = {
  establishmentId: E1,
  familyId: FAMILY,
  request: { means: [{ method: 'CASH', amount: '622.000' }] },
};
const box = { establishmentId: E1, academicYearId: YEAR, studentId: MERIEM, month: '2026-12' };
const late = { establishmentId: E1, q: 'ben', sort: 'late,desc', page: 0, totals: false };
const cheques = { establishmentId: E1, q: 'ben', group: 'TO_DEPOSIT', page: 0 };
const ROUTES = [
  ['family-accounts', findFamily, { establishmentId: E1, q: 'ben' }],
  ['payments', search, { kind: 'payments', establishmentId: E1, q: 'ben', page: 0 }],
  ['sharing-proposals', propose, proposal],
  [
    'payment-effects',
    effect,
    { establishmentId: E1, request: { action: 'CANCEL_PAYMENT', paymentId: PAYMENT } },
  ],
  ['receipt-prints', printReceipt, receipt],
  ['grid-months', gridMonth, box],
  ['late-families', findLate, late],
  ['cheques', findCheques, cheques],
  ['family-account', familyAccount, { establishmentId: E1, familyId: FAMILY }],
] as const;

describe('BFF routes of the payments (F-105, F-106)', () => {
  const logs = [vi.spyOn(console, 'warn'), vi.spyOn(console, 'error')];
  beforeEach(() => {
    stubAuthEnv();
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    logs.forEach((log) => log.mockReset().mockImplementation(() => {}));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it.each(ROUTES)(
    '%s: 401 without a session, 403 cross-origin, 400 for a wrong body',
    async (_, route, body) => {
      expect((await route(await request(body, { session: false }))).status).toBe(401);
      expect((await route(await request(body, { origin: 'https://evil.example' }))).status).toBe(
        403,
      );
      expect((await route(await request({ ...body, establishmentId: 'x' }))).status).toBe(400);
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it.each(ROUTES)(
    '%s: the search text and the amounts are never logged',
    async (_, route, body) => {
      fetchMock.mockResolvedValue(problem(500, 'server.error'));
      expect((await route(await request(body))).status).toBe(500);
      fetchMock.mockRejectedValue(new Error('ben 622.000'));
      expect((await route(await request(body))).status).toBe(502);
      expect(JSON.stringify(logs.flatMap((log) => log.mock.calls))).not.toMatch(/ben|622/);
    },
  );

  it('receipt: one POST to the API, the PDF and its copy, never cached', async () => {
    fetchMock.mockResolvedValue(
      new Response('%PDF-1.4', {
        headers: { 'Content-Type': 'application/pdf', 'X-Receipt-Copy': 'DUPLICATE' },
      }),
    );
    const res = await printReceipt(await request(receipt));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(asked().method).toBe('POST');
    expect(new URL(asked().url).pathname).toBe(
      `/api/v1/establishments/${E1}/payments/${PAYMENT}/receipt-prints`,
    );
    expect(await asked().json()).toEqual({ language: 'ar' });
    expect(res.headers.get('Content-Type')).toBe('application/pdf');
    expect(res.headers.get('X-Receipt-Copy')).toBe('DUPLICATE');
    expect(res.headers.get('Cache-Control')).toContain('no-store');
    expect(await res.text()).toBe('%PDF-1.4');
  });

  it('receipt: too many PDFs at once is said, and never asked again by itself (AC-49)', async () => {
    fetchMock.mockResolvedValue(problem(503, 'server.error'));
    const res = await printReceipt(await request(receipt));
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ code: 'server.error' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('receipt: a refusal keeps its code (AC-52)', async () => {
    fetchMock.mockResolvedValue(problem(409, 'receipt.arabicNameMissing'));
    const res = await printReceipt(await request(receipt));
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: 'receipt.arabicNameMissing' });
  });

  it('proposal: the sharing of the server, or the code of its refusal', async () => {
    fetchMock.mockResolvedValueOnce(Response.json(PROPOSAL));
    const ok = await propose(await request(proposal));
    expect(await ok.json()).toEqual({ proposal: PROPOSAL });
    fetchMock.mockResolvedValueOnce(problem(409, 'payment.exceedsInstallment'));
    const refused = await propose(await request(proposal));
    expect(refused.status).toBe(200);
    expect(await refused.json()).toEqual({ proposal: null, code: 'payment.exceedsInstallment' });
  });

  it('F-106: a box comes with the account of its family, found by the API', async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json({ familyId: FAMILY }))
      .mockResolvedValueOnce(Response.json({ installments: [] }));
    const res = await gridMonth(await request({ ...box, month: 'before' }));
    expect(await res.json()).toEqual({
      box: { familyId: FAMILY },
      account: { installments: [] },
    });
    const paths = fetchMock.mock.calls.map(([r]) => new URL((r as Request).url).pathname);
    expect(paths[0]).toMatch(/students\/[^/]+\/months\/before$/);
    expect(paths[1]).toMatch(new RegExp(`family-accounts/${FAMILY}$`));
  });

  it('F-106 AC-31: the total of a search is asked for the OWNER only', async () => {
    fetchMock.mockImplementation(async (r) =>
      Response.json(
        new URL((r as Request).url).pathname.endsWith('money-totals')
          ? { foundLate: '622.000' }
          : { content: [], page: {} },
      ),
    );
    const others = await findLate(await request(late));
    expect(await others.json()).toMatchObject({ foundLate: null });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const owner = await findLate(
      await request({ ...late, totals: true, lateDays: 'OVER_60', situation: 'rejected' }),
    );
    expect(await owner.json()).toMatchObject({ foundLate: '622.000' });
    const query = new URL((fetchMock.mock.calls[2][0] as Request).url).searchParams;
    expect(Object.fromEntries(query)).toEqual({
      q: 'ben',
      lateDays: 'OVER_60',
      rejectedCheque: 'true',
    });
  });

  it('search: filters of the tab only', async () => {
    fetchMock.mockImplementation(async () => Response.json({ content: [], page: {}, people: [] }));
    const body = { establishmentId: E1, q: '00042', page: 1, method: 'CASH', from: '2026-12-01' };
    await search(await request({ ...body, kind: 'payments' }));
    expect(Object.fromEntries(new URL(asked().url).searchParams)).toEqual({
      q: '00042',
      page: '1',
      size: '25',
      method: 'CASH',
      from: '2026-12-01',
    });
    fetchMock.mockClear();
    await search(await request({ ...body, kind: 'reversals' }));
    expect(new URL(asked().url).pathname).toMatch(/payment-reversals$/);
    expect(new URL(asked().url).searchParams.has('method')).toBe(false);
  });
});
