// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeSession, stubAuthEnv, TEST_KEY } from '../../../../test/auth-fixtures';
import { sealSession } from '@/lib/auth/session';
import { POST } from './route';

const oidc = vi.hoisted(() => ({ refreshSession: vi.fn(), isInvalidGrant: vi.fn(() => false) }));
vi.mock('@/lib/auth/oidc', () => oidc);
import { POST as searchFamilies } from '../families/route';

const fetchMock = vi.fn<typeof fetch>();
const FAMILY = '0193b1c2-7a00-7000-8000-000000000a11';
const E2 = '0193b1c2-7a00-7000-8000-000000000502';

async function post(
  path: string,
  body: unknown,
  {
    origin = 'http://localhost:3000',
    session = true,
    sessionOverrides = {} as Record<string, unknown>,
  } = {},
) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (origin) headers.origin = origin;
  if (session) {
    headers.cookie = `__Host-myschool_session=${await sealSession(await makeSession(sessionOverrides), [TEST_KEY])}`;
  }
  return new NextRequest(`http://localhost:3000${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}

describe('POST /bff/family-lookups (AC-8, spec Design §6.4/§10.1)', () => {
  beforeEach(() => {
    stubAuthEnv();
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('no session → 401, nothing sent', async () => {
    const res = await POST(
      await post('/bff/family-lookups', { phone: '98123456' }, { session: false }),
    );
    expect(res.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(['https://evil.example', ''])('cross-origin (%s) → 403, nothing sent', async (origin) => {
    const res = await POST(await post('/bff/family-lookups', { phone: '98123456' }, { origin }));
    expect(res.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('forwards only the phone with the bearer, answers what the callout shows', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({
        found: true,
        family: {
          id: FAMILY,
          visible: false,
          guardians: [
            {
              lastNameFr: 'Kefi',
              firstNameFr: 'Lotfi',
              relationship: 'FATHER',
              primary: true,
              phone: null,
              email: null,
            },
          ],
          children: [
            {
              inScope: false,
              lastNameFr: 'Kefi',
              firstNameFr: 'Omar',
              establishment: { id: E2, nameFr: 'Lycée' },
            },
          ],
        },
      }),
    );
    const res = await POST(
      await post('/bff/family-lookups', { phone: '20 000 113', extra: 'dropped' }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    const sent = fetchMock.mock.calls[0][0] as Request;
    expect(new URL(sent.url).pathname).toBe('/api/v1/family-lookups');
    expect(new URL(sent.url).search).toBe('');
    expect(sent.headers.get('authorization')).toMatch(/^Bearer /);
    expect(await sent.json()).toEqual({ phone: '20 000 113' });
    const body = await res.json();
    expect(body.family.guardians[0]).not.toHaveProperty('email');
    expect(body.family.guardians[0].phone).toBeNull();
    expect(body.family.children[0]).toMatchObject({ inScope: false, firstNameFr: 'Omar' });
  });

  it('keeps 429 and Retry-After (60 lookups per minute), never the backend body', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json(
        { status: 429, code: 'request.rateLimited', detail: 'internal' },
        { status: 429, headers: { 'Retry-After': '42' } },
      ),
    );
    const res = await POST(await post('/bff/family-lookups', { phone: '98123456' }));
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('42');
    expect(await res.json()).toEqual({ status: 429, code: 'request.rateLimited' });
  });

  it('rejects a missing or oversized phone locally', async () => {
    expect((await POST(await post('/bff/family-lookups', {}))).status).toBe(400);
    expect((await POST(await post('/bff/family-lookups', { phone: '9'.repeat(31) }))).status).toBe(
      400,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('BFF session refresh and expiry (review #7)', () => {
  beforeEach(() => {
    stubAuthEnv();
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    oidc.refreshSession.mockReset();
    oidc.isInvalidGrant.mockReset();
    oidc.isInvalidGrant.mockReturnValue(false);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  const soon = () => Math.floor(Date.now() / 1000) + 10;

  it('refreshes a token about to expire, calls with the new one and rewrites the cookie', async () => {
    oidc.refreshSession.mockImplementation(async (_env, s) => ({
      ...s,
      accessToken: 'fresh-token',
      accessTokenExpiresAt: Math.floor(Date.now() / 1000) + 300,
    }));
    fetchMock.mockResolvedValueOnce(Response.json({ found: false }));
    const res = await POST(
      await post(
        '/bff/family-lookups',
        { phone: '98123456' },
        {
          sessionOverrides: { accessTokenExpiresAt: soon() },
        },
      ),
    );
    expect(res.status).toBe(200);
    expect(oidc.refreshSession).toHaveBeenCalledTimes(1);
    const sent = fetchMock.mock.calls[0][0] as Request;
    expect(sent.headers.get('authorization')).toBe('Bearer fresh-token');
    expect(res.cookies.get('__Host-myschool_session')?.value).toBeTruthy();
  });

  it('a refused refresh (invalid_grant) answers 401 auth.sessionExpired, nothing sent', async () => {
    oidc.refreshSession.mockRejectedValueOnce(new Error('invalid_grant'));
    oidc.isInvalidGrant.mockReturnValue(true);
    const res = await POST(
      await post(
        '/bff/family-lookups',
        { phone: '98123456' },
        {
          sessionOverrides: { accessTokenExpiresAt: soon() },
        },
      ),
    );
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ status: 401, code: 'auth.sessionExpired' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('a token rejected by the backend (401) answers auth.sessionExpired, no refresh needed', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ status: 401, code: 'auth.unauthenticated' }, { status: 401 }),
    );
    const res = await searchFamilies(await post('/bff/families', { q: 'Ben' }));
    expect(res.status).toBe(401);
    expect((await res.json()).code).toBe('auth.sessionExpired');
    expect(oidc.refreshSession).not.toHaveBeenCalled();
  });
});

describe('POST /bff/families (move dialog search)', () => {
  beforeEach(() => {
    stubAuthEnv();
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('searches with digits only for a phone query, first 10 matches', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({
        content: [
          {
            id: FAMILY,
            primaryGuardian: { lastNameFr: 'Kefi', relationship: 'FATHER', phone: '+21620000113' },
            activeStudentCount: 1,
            studentCount: 1,
          },
        ],
        page: { number: 0, size: 10, totalElements: 1, totalPages: 1 },
      }),
    );
    const res = await searchFamilies(await post('/bff/families', { q: '20 000' }));
    expect(res.status).toBe(200);
    const url = new URL((fetchMock.mock.calls[0][0] as Request).url);
    expect(url.searchParams.get('q')).toBe('20000');
    expect(url.searchParams.get('size')).toBe('10');
    expect((await res.json()).content).toEqual([
      {
        id: FAMILY,
        primaryGuardian: { lastNameFr: 'Kefi', relationship: 'FATHER', phone: '+21620000113' },
        activeStudentCount: 1,
      },
    ]);
  });

  it('needs 2 characters', async () => {
    expect((await searchFamilies(await post('/bff/families', { q: 'b' }))).status).toBe(400);
  });
});
