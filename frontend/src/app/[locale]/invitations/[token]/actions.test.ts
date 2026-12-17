// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fakeAccessToken,
  makeSession,
  MemoryJar,
  ORG_B,
  stubAuthEnv,
  TEST_KEY,
} from '../../../../../test/auth-fixtures';
import { oidcSpies, tokenResponse } from '../../../../../test/oidc-mock';

vi.mock('openid-client', async (importOriginal) =>
  (await import('../../../../../test/oidc-mock')).openidClientMock(importOriginal),
);
const nav = vi.hoisted(() => ({
  redirect: vi.fn((url: string) => {
    throw Object.assign(new Error('NEXT_REDIRECT'), { url });
  }),
}));
vi.mock('next/navigation', () => ({
  redirect: nav.redirect,
  unstable_rethrow: (e: unknown) => {
    if (e instanceof Error && e.message === 'NEXT_REDIRECT') throw e;
  },
}));
vi.mock('next-intl/server', () => ({ getLocale: async () => 'ar' }));
const jar = vi.hoisted(() => ({ current: null as unknown, ip: '10.0.0.1' }));
vi.mock('next/headers', () => ({
  cookies: async () => jar.current,
  headers: async () => new Headers({ 'x-forwarded-for': jar.ip }),
}));

const fetchMock = vi.fn<typeof fetch>();
let ipCounter = 0;
const TOKEN = 'dev-only-invitation-token-el-amal-owner-b00';

function problem(status: number, code: string, headers: Record<string, string> = {}) {
  return Response.json(
    { type: 'about:blank', title: 'x', status, code },
    { status, headers: { 'Content-Type': 'application/problem+json', ...headers } },
  );
}

describe('invitation actions (F-004 §6.4, §6.5)', () => {
  let memory: MemoryJar;

  beforeEach(async () => {
    stubAuthEnv();
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    nav.redirect.mockClear();
    oidcSpies.refreshTokenGrant.mockReset();
    const { resetOidcConfig } = await import('@/lib/auth/oidc');
    resetOidcConfig();
    const { sealSession } = await import('@/lib/auth/session');
    memory = new MemoryJar({
      '__Host-myschool_session': await sealSession((await makeSession()) as never, [TEST_KEY]),
    });
    jar.current = memory;
    jar.ip = `10.0.${++ipCounter}.1`; // fresh BFF rate-limit window per test
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  describe('requestAccount (AC-3)', () => {
    it('public call without bearer; 202 → ok', async () => {
      fetchMock.mockResolvedValueOnce(new Response(null, { status: 202 }));
      const { requestAccount } = await import('./actions');
      await expect(requestAccount(TOKEN)).resolves.toEqual({ ok: true });
      const request = fetchMock.mock.calls[0][0] as Request;
      expect(request.url).toBe(`http://backend.test/api/v1/invitations/${TOKEN}/account`);
      expect(request.headers.get('authorization')).toBeNull();
      expect(request.headers.get('x-request-id')).toBeTruthy();
    });

    it('malformed token → invitation.notFound without calling the backend', async () => {
      const { requestAccount } = await import('./actions');
      await expect(requestAccount('short')).resolves.toEqual({
        ok: false,
        code: 'invitation.notFound',
      });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('backend 429 → rateLimited with Retry-After; 410/503 codes', async () => {
      fetchMock.mockResolvedValueOnce(
        problem(429, 'request.rateLimited', { 'Retry-After': '240' }),
      );
      fetchMock.mockResolvedValueOnce(problem(410, 'invitation.expired'));
      fetchMock.mockResolvedValueOnce(problem(503, 'identity.providerUnavailable'));
      const { requestAccount } = await import('./actions');
      await expect(requestAccount(TOKEN)).resolves.toEqual({
        ok: false,
        code: 'request.rateLimited',
        retryAfterSeconds: 240,
      });
      await expect(requestAccount(TOKEN)).resolves.toEqual({
        ok: false,
        code: 'invitation.expired',
      });
      await expect(requestAccount(TOKEN)).resolves.toEqual({
        ok: false,
        code: 'identity.providerUnavailable',
      });
    });

    it('BFF per-IP limit: 5 per minute, then 429 without calling the backend', async () => {
      fetchMock.mockImplementation(async () => new Response(null, { status: 202 }));
      const { requestAccount } = await import('./actions');
      for (let i = 0; i < 5; i++)
        await expect(requestAccount(TOKEN)).resolves.toEqual({ ok: true });
      await expect(requestAccount(TOKEN)).resolves.toMatchObject({
        ok: false,
        code: 'request.rateLimited',
      });
      expect(fetchMock).toHaveBeenCalledTimes(5);
    });
  });

  describe('acceptInvitation (AC-3/AC-4)', () => {
    it('accept → tenant switch → session saved → /{locale}/setup', async () => {
      fetchMock.mockResolvedValueOnce(Response.json({ organizationId: ORG_B, role: 'OWNER' }));
      fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
      oidcSpies.refreshTokenGrant.mockResolvedValueOnce(
        tokenResponse({ access_token: await fakeAccessToken({ tenant_id: ORG_B }) }),
      );
      const { acceptInvitation } = await import('./accept/actions');

      await expect(acceptInvitation(TOKEN)).rejects.toThrow('NEXT_REDIRECT');

      const accept = fetchMock.mock.calls[0][0] as Request;
      expect(accept.url).toBe(`http://backend.test/api/v1/invitations/${TOKEN}/accept`);
      expect(accept.headers.get('authorization')).toMatch(/^Bearer /);
      expect((fetchMock.mock.calls[1][0] as Request).url).toBe(
        'http://backend.test/api/v1/me/active-tenant',
      );
      expect(nav.redirect).toHaveBeenCalledWith('/ar/setup');
      const { unsealSession } = await import('@/lib/auth/session');
      const saved = await unsealSession(memory.get('__Host-myschool_session')?.value, [TEST_KEY]);
      expect(saved?.activeTenantId).toBe(ORG_B);
    });

    it('emailMismatch (403) is returned, not turned into the forbidden page', async () => {
      fetchMock.mockResolvedValueOnce(problem(403, 'invitation.emailMismatch'));
      const { acceptInvitation } = await import('./accept/actions');
      await expect(acceptInvitation(TOKEN)).resolves.toEqual({ code: 'invitation.emailMismatch' });
      expect(nav.redirect).not.toHaveBeenCalled();
    });

    it('accountInOtherOrganization (409, F-006 AC-6): code returned, no tenant switch, session kept', async () => {
      fetchMock.mockResolvedValueOnce(problem(409, 'invitation.accountInOtherOrganization'));
      const before = memory.get('__Host-myschool_session')?.value;
      const { acceptInvitation } = await import('./accept/actions');
      await expect(acceptInvitation(TOKEN)).resolves.toEqual({
        code: 'invitation.accountInOtherOrganization',
      });
      expect(fetchMock).toHaveBeenCalledTimes(1); // never POST /me/active-tenant
      expect(oidcSpies.refreshTokenGrant).not.toHaveBeenCalled();
      expect(nav.redirect).not.toHaveBeenCalled();
      expect(memory.get('__Host-myschool_session')?.value).toBe(before);
    });

    it.each(['invitation.expired', 'invitation.alreadyUsed', 'invitation.revoked'])(
      '410 %s → code',
      async (code) => {
        fetchMock.mockResolvedValueOnce(problem(410, code));
        const { acceptInvitation } = await import('./accept/actions');
        await expect(acceptInvitation(TOKEN)).resolves.toEqual({ code });
      },
    );

    it('switch fails after acceptance → tenant.switchFailed (retry is idempotent)', async () => {
      fetchMock.mockResolvedValueOnce(Response.json({ organizationId: ORG_B, role: 'OWNER' }));
      fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
      oidcSpies.refreshTokenGrant.mockResolvedValue(
        tokenResponse({ access_token: await fakeAccessToken({ tenant_id: 'other' }) }),
      );
      const { acceptInvitation } = await import('./accept/actions');
      await expect(acceptInvitation(TOKEN)).resolves.toEqual({ code: 'tenant.switchFailed' });
    });

    it('no session → login', async () => {
      jar.current = new MemoryJar();
      const { acceptInvitation } = await import('./accept/actions');
      await expect(acceptInvitation(TOKEN)).rejects.toThrow('NEXT_REDIRECT');
      expect(nav.redirect).toHaveBeenCalledWith('/auth/login');
    });
  });
});
