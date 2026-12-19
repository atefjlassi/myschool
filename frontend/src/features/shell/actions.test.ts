// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fakeAccessToken,
  makeSession,
  MemoryJar,
  ORG_A,
  ORG_B,
  stubAuthEnv,
  TEST_KEY,
} from '../../../test/auth-fixtures';
import { oidcSpies, tokenResponse } from '../../../test/oidc-mock';

vi.mock('openid-client', async (importOriginal) =>
  (await import('../../../test/oidc-mock')).openidClientMock(importOriginal),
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

const jar = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('next/headers', () => ({
  cookies: async () => jar.current,
  headers: async () => new Headers(),
}));

const fetchMock = vi.fn<typeof fetch>();

async function sessionCookie(session: object) {
  const { sealSession } = await import('@/lib/auth/session');
  return sealSession(session as never, [TEST_KEY]);
}

describe('shell actions', () => {
  let memory: MemoryJar;

  beforeEach(async () => {
    stubAuthEnv();
    const { resetOidcConfig } = await import('@/lib/auth/oidc');
    resetOidcConfig();
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    oidcSpies.refreshTokenGrant.mockReset();
    nav.redirect.mockClear();
    memory = new MemoryJar({ '__Host-myschool_session': await sessionCookie(await makeSession()) });
    jar.current = memory;
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  describe('switchTenant (AC-23)', () => {
    it('validates input with zod', async () => {
      const { switchTenant } = await import('./actions');
      await expect(switchTenant({ organizationId: 'nope', tenantId: ORG_A })).resolves.toEqual({
        code: 'request.invalid',
      });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('refuses a form rendered for another tenant (BFF consistency check)', async () => {
      const { switchTenant } = await import('./actions');
      await expect(switchTenant({ organizationId: ORG_B, tenantId: ORG_B })).resolves.toEqual({
        code: 'tenant.changed',
      });
    });

    it('POSTs active-tenant, refreshes, checks the claim, saves the session and reloads home', async () => {
      fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
      oidcSpies.refreshTokenGrant.mockResolvedValueOnce(
        tokenResponse({ access_token: await fakeAccessToken({ tenant_id: ORG_B }) }),
      );
      const { switchTenant } = await import('./actions');

      await expect(switchTenant({ organizationId: ORG_B, tenantId: ORG_A })).rejects.toThrow(
        'NEXT_REDIRECT',
      );

      const request = fetchMock.mock.calls[0][0] as Request;
      expect(request.method).toBe('POST');
      expect(request.url).toBe('http://backend.test/api/v1/me/active-tenant');
      expect(await request.json()).toEqual({ organizationId: ORG_B });
      expect(oidcSpies.refreshTokenGrant).toHaveBeenCalledTimes(1);
      expect(nav.redirect).toHaveBeenCalledWith('/ar');
      const { unsealSession } = await import('@/lib/auth/session');
      const saved = await unsealSession(memory.get('__Host-myschool_session')?.value, [TEST_KEY]);
      expect(saved?.activeTenantId).toBe(ORG_B);
    });

    it('retries the refresh once when the claim is still the old tenant', async () => {
      fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
      oidcSpies.refreshTokenGrant
        .mockResolvedValueOnce(
          tokenResponse({ access_token: await fakeAccessToken({ tenant_id: ORG_A }) }),
        )
        .mockResolvedValueOnce(
          tokenResponse({ access_token: await fakeAccessToken({ tenant_id: ORG_B }) }),
        );
      const { switchTenant } = await import('./actions');

      await expect(switchTenant({ organizationId: ORG_B, tenantId: ORG_A })).rejects.toThrow(
        'NEXT_REDIRECT',
      );
      expect(oidcSpies.refreshTokenGrant).toHaveBeenCalledTimes(2);
    });

    it('fails with tenant.switchFailed when the claim never changes, keeping the session', async () => {
      const before = memory.get('__Host-myschool_session')?.value;
      fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
      oidcSpies.refreshTokenGrant.mockResolvedValue(
        tokenResponse({ access_token: await fakeAccessToken({ tenant_id: ORG_A }) }),
      );
      const { switchTenant } = await import('./actions');

      await expect(switchTenant({ organizationId: ORG_B, tenantId: ORG_A })).resolves.toEqual({
        code: 'tenant.switchFailed',
      });
      expect(oidcSpies.refreshTokenGrant).toHaveBeenCalledTimes(2);
      expect(memory.get('__Host-myschool_session')?.value).toBe(before);
    });

    it('returns the backend code (tenant.forbidden, identity.providerUnavailable) without refreshing', async () => {
      fetchMock.mockResolvedValueOnce(
        Response.json(
          { type: 'about:blank', title: 'Forbidden', status: 403, code: 'tenant.forbidden' },
          { status: 403 },
        ),
      );
      fetchMock.mockResolvedValueOnce(
        Response.json(
          { type: 'about:blank', title: 'x', status: 503, code: 'identity.providerUnavailable' },
          { status: 503 },
        ),
      );
      const { switchTenant } = await import('./actions');

      await expect(switchTenant({ organizationId: ORG_B, tenantId: ORG_A })).resolves.toEqual({
        code: 'tenant.forbidden',
      });
      await expect(switchTenant({ organizationId: ORG_B, tenantId: ORG_A })).resolves.toEqual({
        code: 'identity.providerUnavailable',
      });
      expect(oidcSpies.refreshTokenGrant).not.toHaveBeenCalled();
      expect(nav.redirect).not.toHaveBeenCalled();
    });

    it('redirects to login without a session', async () => {
      jar.current = new MemoryJar();
      const { switchTenant } = await import('./actions');
      await expect(switchTenant({ organizationId: ORG_B, tenantId: ORG_A })).rejects.toThrow(
        'NEXT_REDIRECT',
      );
      expect(nav.redirect).toHaveBeenCalledWith('/auth/login');
    });
  });

  describe('setPreferredLocale (Decision 2)', () => {
    it('sets NEXT_LOCALE and PUTs the preference', async () => {
      fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
      const { setPreferredLocale } = await import('./actions');

      await setPreferredLocale('ar');

      expect(memory.get('NEXT_LOCALE')?.value).toBe('ar');
      const request = fetchMock.mock.calls[0][0] as Request;
      expect(request.method).toBe('PUT');
      expect(request.url).toBe('http://backend.test/api/v1/me/preferred-locale');
      expect(await request.json()).toEqual({ locale: 'ar' });
    });

    it.each([['en'], [''], [null], [42], [{ locale: 'ar' }], ['AR']])(
      'rejects %j (zod) without touching the cookie or the backend',
      async (input) => {
        const { setPreferredLocale } = await import('./actions');
        await expect(setPreferredLocale(input)).resolves.toBeNull();
        expect(memory.get('NEXT_LOCALE')).toBeUndefined();
        expect(fetchMock).not.toHaveBeenCalled();
      },
    );

    it('is best effort: backend failures are ignored, unknown locales rejected', async () => {
      fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));
      const { setPreferredLocale } = await import('./actions');

      await expect(setPreferredLocale('fr')).resolves.toBeNull();
      expect(memory.get('NEXT_LOCALE')?.value).toBe('fr');
      await expect(setPreferredLocale('en')).resolves.toBeNull();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('ignores other error statuses (500): the language still switches', async () => {
      fetchMock.mockResolvedValueOnce(
        new Response(JSON.stringify({ status: 500, code: 'server.error' }), {
          status: 500,
          headers: { 'Content-Type': 'application/problem+json' },
        }),
      );
      const { setPreferredLocale } = await import('./actions');

      await expect(setPreferredLocale('ar')).resolves.toBeNull();
      expect(memory.get('NEXT_LOCALE')?.value).toBe('ar');
    });

    it('503 identity.providerUnavailable: nothing saved, cookie untouched, code returned', async () => {
      fetchMock.mockResolvedValueOnce(
        new Response(
          JSON.stringify({ status: 503, code: 'identity.providerUnavailable', title: 'x' }),
          { status: 503, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      );
      const { setPreferredLocale } = await import('./actions');

      await expect(setPreferredLocale('ar')).resolves.toEqual({
        code: 'identity.providerUnavailable',
      });
      expect(memory.get('NEXT_LOCALE')).toBeUndefined();
    });
  });
});
