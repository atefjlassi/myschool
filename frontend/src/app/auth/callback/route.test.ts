// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fakeAccessToken,
  ORG_A,
  ORG_B,
  stubAuthEnv,
  TEST_KEY,
} from '../../../../test/auth-fixtures';
import { oidcSpies, tokenResponse } from '../../../../test/oidc-mock';
import { resetOidcConfig } from '@/lib/auth/oidc';
import { seal, unsealSession } from '@/lib/auth/session';
import { GET } from './route';

vi.mock('openid-client', async (importOriginal) =>
  (await import('../../../../test/oidc-mock')).openidClientMock(importOriginal),
);

const fetchMock = vi.fn<typeof fetch>();

function me(overrides: Record<string, unknown> = {}) {
  return {
    user: {
      id: 'u1',
      displayName: 'Karim Haddad',
      email: null,
      preferredLocale: 'ar',
      platformAdmin: false,
    },
    activeTenant: { id: ORG_A, legalNameFr: 'École Les Oliviers', status: 'ACTIVE' },
    roles: ['TEACHER'],
    organizations: [
      { id: ORG_B, legalNameFr: 'École El Amal', status: 'ACTIVE' },
      { id: ORG_A, legalNameFr: 'École Les Oliviers', status: 'ACTIVE' },
    ],
    establishments: [],
    ...overrides,
  };
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function callback(tx: Record<string, unknown> | null, extraCookie = '') {
  const cookies: string[] = [];
  if (tx) cookies.push(`__Host-myschool_auth=${await seal(tx, [TEST_KEY], 600)}`);
  if (extraCookie) cookies.push(extraCookie);
  return GET(
    new NextRequest('http://internal:3000/auth/callback?code=abc&state=st-1', {
      headers: { cookie: cookies.join('; ') },
    }),
  );
}

const TX = {
  state: 'st-1',
  nonce: 'n-1',
  codeVerifier: 'v'.repeat(43),
  returnTo: null,
  locale: null,
};

describe('GET /auth/callback (AC-15, §6 first login)', () => {
  beforeEach(() => {
    stubAuthEnv();
    resetOidcConfig();
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    oidcSpies.authorizationCodeGrant.mockReset();
    oidcSpies.refreshTokenGrant.mockReset();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('checks state/nonce/PKCE, sets the session and NEXT_LOCALE, and returns to returnTo', async () => {
    oidcSpies.authorizationCodeGrant.mockResolvedValueOnce(
      tokenResponse({
        access_token: await fakeAccessToken({ tenant_id: ORG_A }),
        refresh_token: 'rt',
        id_token: 'idt',
      }),
    );
    fetchMock.mockResolvedValueOnce(json(me()));

    const res = await callback({ ...TX, returnTo: '/fr/students?x=1' });

    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('http://localhost:3000/fr/students?x=1');
    const [, currentUrl, checks] = oidcSpies.authorizationCodeGrant.mock.calls[0];
    // Rebuilt on APP_URL, not the internal host.
    expect(String(currentUrl)).toBe('http://localhost:3000/auth/callback?code=abc&state=st-1');
    expect(checks).toEqual({
      pkceCodeVerifier: TX.codeVerifier,
      expectedState: 'st-1',
      expectedNonce: 'n-1',
      idTokenExpected: true,
    });
    const meRequest = fetchMock.mock.calls[0][0] as Request;
    expect(meRequest.url).toBe('http://backend.test/api/v1/me');
    expect(meRequest.headers.get('authorization')).toMatch(/^Bearer ey/);

    const session = await unsealSession(res.cookies.get('__Host-myschool_session')!.value, [
      TEST_KEY,
    ]);
    expect(session).toMatchObject({ sub: 'user-1', activeTenantId: ORG_A, idToken: 'idt' });
    expect(res.cookies.get('NEXT_LOCALE')?.value).toBe('ar');
    expect(res.cookies.get('__Host-myschool_auth')?.maxAge).toBe(0);
  });

  it('keeps an existing NEXT_LOCALE and goes to /{locale} without returnTo', async () => {
    oidcSpies.authorizationCodeGrant.mockResolvedValueOnce(
      tokenResponse({
        access_token: await fakeAccessToken({ tenant_id: ORG_A }),
        refresh_token: 'rt',
        id_token: 'idt',
      }),
    );
    fetchMock.mockResolvedValueOnce(json(me()));

    const res = await callback(TX, 'NEXT_LOCALE=fr');

    expect(res.headers.get('location')).toBe('http://localhost:3000/fr');
    expect(res.cookies.get('NEXT_LOCALE')).toBeUndefined();
  });

  it('F-004: a platform admin without organization lands on the console, unless returnTo', async () => {
    const admin = me({
      user: { ...me().user, platformAdmin: true },
      activeTenant: null,
      roles: [],
      organizations: [],
    });
    for (const [tx, expected] of [
      [TX, 'http://localhost:3000/fr/platform/organizations'],
      [{ ...TX, returnTo: '/fr/students' }, 'http://localhost:3000/fr/students'],
    ] as const) {
      oidcSpies.authorizationCodeGrant.mockResolvedValueOnce(
        tokenResponse({
          access_token: await fakeAccessToken({}),
          refresh_token: 'rt',
          id_token: 'idt',
        }),
      );
      fetchMock.mockResolvedValueOnce(json(admin));
      const res = await callback(tx, 'NEXT_LOCALE=ar');
      expect(res.headers.get('location')).toBe(expected);
    }
  });

  it('activates the first organization when the token has no active tenant (first login)', async () => {
    oidcSpies.authorizationCodeGrant.mockResolvedValueOnce(
      tokenResponse({
        access_token: await fakeAccessToken({}),
        refresh_token: 'rt',
        id_token: 'idt',
      }),
    );
    oidcSpies.refreshTokenGrant.mockResolvedValueOnce(
      tokenResponse({
        access_token: await fakeAccessToken({ tenant_id: ORG_B }),
        refresh_token: 'rt2',
      }),
    );
    fetchMock
      .mockResolvedValueOnce(json(me({ activeTenant: null, roles: [] })))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    const res = await callback(TX);

    const switchRequest = fetchMock.mock.calls[1][0] as Request;
    expect(switchRequest.url).toBe('http://backend.test/api/v1/me/active-tenant');
    expect(await switchRequest.json()).toEqual({ organizationId: ORG_B });
    const session = await unsealSession(res.cookies.get('__Host-myschool_session')!.value, [
      TEST_KEY,
    ]);
    expect(session).toMatchObject({ activeTenantId: ORG_B, refreshToken: 'rt2', idToken: 'idt' });
  });

  it('restarts the login when the transaction cookie is missing or expired', async () => {
    const res = await callback(null);
    expect(res.headers.get('location')).toBe('http://localhost:3000/auth/login');
    expect(oidcSpies.authorizationCodeGrant).not.toHaveBeenCalled();
  });

  it('shows the login-failed page when the code grant fails (state mismatch, bad code…)', async () => {
    oidcSpies.authorizationCodeGrant.mockRejectedValueOnce(new Error('unexpected "state"'));
    const res = await callback({ ...TX, locale: 'ar' });
    expect(res.headers.get('location')).toBe(
      'http://localhost:3000/ar/error?code=auth.loginFailed',
    );
    expect(res.cookies.get('__Host-myschool_session')).toBeUndefined();
  });
});

describe('GET /auth/callback language carry-over (F-007 AC-34…36, CP4 rule after CP0)', () => {
  beforeEach(() => {
    stubAuthEnv();
    resetOidcConfig();
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    oidcSpies.authorizationCodeGrant.mockReset();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** Code grant whose ID token carries `locale` (omitted when undefined). */
  async function grant(locale?: unknown) {
    oidcSpies.authorizationCodeGrant.mockResolvedValueOnce(
      tokenResponse({
        access_token: await fakeAccessToken({ tenant_id: ORG_A }),
        refresh_token: 'rt',
        id_token: 'idt',
        locale,
      }),
    );
  }

  function userWith(preferredLocale: string, extra: Record<string, unknown> = {}) {
    return me({ user: { ...me().user, preferredLocale, ...extra } });
  }

  function preferenceCalls() {
    return fetchMock.mock.calls
      .map(([input]) => input as Request)
      .filter((r) => r.url.endsWith('/api/v1/me/preferred-locale'));
  }

  it('switch fr → ar: swaps the returnTo locale (query and hash kept), sets NEXT_LOCALE, saves the preference', async () => {
    await grant('ar');
    fetchMock
      .mockResolvedValueOnce(json(userWith('fr')))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    const res = await callback(
      { ...TX, returnTo: '/fr/students?x=1#h', locale: 'fr' },
      'NEXT_LOCALE=fr',
    );

    expect(res.headers.get('location')).toBe('http://localhost:3000/ar/students?x=1#h');
    expect(res.cookies.get('NEXT_LOCALE')?.value).toBe('ar');
    const [put] = preferenceCalls();
    expect(preferenceCalls()).toHaveLength(1);
    expect(put.method).toBe('PUT');
    expect(put.headers.get('authorization')).toMatch(/^Bearer ey/);
    expect(await put.json()).toEqual({ locale: 'ar' });
    expect(res.cookies.get('__Host-myschool_session')).toBeDefined();
  });

  it('switch ar → fr without returnTo: lands on /fr and overrides the NEXT_LOCALE cookie', async () => {
    await grant('fr');
    fetchMock
      .mockResolvedValueOnce(json(userWith('ar')))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    const res = await callback({ ...TX, locale: 'ar' }, 'NEXT_LOCALE=ar');

    expect(res.headers.get('location')).toBe('http://localhost:3000/fr');
    expect(res.cookies.get('NEXT_LOCALE')?.value).toBe('fr');
    expect(preferenceCalls()).toHaveLength(1);
    expect(await preferenceCalls()[0].json()).toEqual({ locale: 'fr' });
  });

  it('no switch (claim = stored preference): returnTo, cookie and preference unchanged', async () => {
    await grant('ar');
    fetchMock.mockResolvedValueOnce(json(userWith('ar')));

    const res = await callback({ ...TX, returnTo: '/fr/students', locale: 'fr' }, 'NEXT_LOCALE=fr');

    expect(res.headers.get('location')).toBe('http://localhost:3000/fr/students');
    expect(res.cookies.get('NEXT_LOCALE')).toBeUndefined();
    expect(preferenceCalls()).toHaveLength(0);
  });

  it('opening /ar/… while the preference is fr is not a switch', async () => {
    await grant('fr');
    fetchMock.mockResolvedValueOnce(json(userWith('fr')));

    const res = await callback({ ...TX, returnTo: '/ar/students', locale: 'ar' }, 'NEXT_LOCALE=ar');

    expect(res.headers.get('location')).toBe('http://localhost:3000/ar/students');
    expect(res.cookies.get('NEXT_LOCALE')).toBeUndefined();
    expect(preferenceCalls()).toHaveLength(0);
  });

  it.each([
    ['missing', undefined],
    ['unsupported', 'en'],
    ['not a string', 42],
  ])("AC-36: a %s claim keeps today's rule and saves nothing", async (_label, claim) => {
    await grant(claim);
    fetchMock.mockResolvedValueOnce(json(userWith('ar')));

    const res = await callback({ ...TX, returnTo: '/fr/students' });

    expect(res.headers.get('location')).toBe('http://localhost:3000/fr/students');
    // No cookie yet → set from the stored preference, as before F-007.
    expect(res.cookies.get('NEXT_LOCALE')?.value).toBe('ar');
    expect(preferenceCalls()).toHaveLength(0);
  });

  it('AC-35: a platform admin without organization who chose ar still opens the French console; cookie untouched', async () => {
    const admin = me({
      user: { ...me().user, preferredLocale: 'fr', platformAdmin: true },
      activeTenant: null,
      roles: [],
      organizations: [],
    });
    oidcSpies.authorizationCodeGrant.mockResolvedValueOnce(
      tokenResponse({
        access_token: await fakeAccessToken({}),
        refresh_token: 'rt',
        id_token: 'idt',
        locale: 'ar',
      }),
    );
    fetchMock
      .mockResolvedValueOnce(json(admin))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    const res = await callback(TX, 'NEXT_LOCALE=fr');

    expect(res.headers.get('location')).toBe('http://localhost:3000/fr/platform/organizations');
    expect(res.cookies.get('NEXT_LOCALE')).toBeUndefined();
    // The choice is still saved as the preference (G4); only the console stays French.
    expect(preferenceCalls()).toHaveLength(1);
    expect(await preferenceCalls()[0].json()).toEqual({ locale: 'ar' });
  });

  it('AC-35: returnTo=/fr/platform/… is never swapped', async () => {
    await grant('ar');
    fetchMock
      .mockResolvedValueOnce(json(userWith('fr', { platformAdmin: true })))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    const res = await callback(
      { ...TX, returnTo: '/fr/platform/organizations?page=2' },
      'NEXT_LOCALE=fr',
    );

    expect(res.headers.get('location')).toBe(
      'http://localhost:3000/fr/platform/organizations?page=2',
    );
    expect(res.cookies.get('NEXT_LOCALE')).toBeUndefined();
  });

  it('ADR-0008 §4: an unsafe returnTo in the transaction is refused, even on a switch', async () => {
    for (const evil of ['//evil.example/fr', 'https://evil.example/fr', '/\\evil.example']) {
      await grant('ar');
      fetchMock
        .mockResolvedValueOnce(json(userWith('fr')))
        .mockResolvedValueOnce(new Response(null, { status: 204 }));

      const res = await callback({ ...TX, returnTo: evil }, 'NEXT_LOCALE=fr');

      expect(res.headers.get('location')).toBe('http://localhost:3000/ar');
    }
  });

  it.each([
    ['answers 500', () => Promise.resolve(json({ code: 'server.error' }, 500))],
    [
      'answers 401 (API-client redirect)',
      () => Promise.resolve(new Response(null, { status: 401 })),
    ],
    ['throws (network)', () => Promise.reject(new TypeError('fetch failed'))],
  ])('a preference save that %s does not affect the redirect', async (_label, failure) => {
    await grant('ar');
    fetchMock.mockResolvedValueOnce(json(userWith('fr'))).mockImplementationOnce(failure);

    const res = await callback({ ...TX, returnTo: '/fr/students' }, 'NEXT_LOCALE=fr');

    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('http://localhost:3000/ar/students');
    expect(res.cookies.get('NEXT_LOCALE')?.value).toBe('ar');
    expect(res.cookies.get('__Host-myschool_session')).toBeDefined();
    expect(res.cookies.get('__Host-myschool_auth')?.maxAge).toBe(0);
  });

  it('logs a failed preference save (status only, no personal data)', async () => {
    await grant('ar');
    fetchMock
      .mockResolvedValueOnce(json(userWith('fr')))
      .mockResolvedValueOnce(json({ code: 'server.error' }, 500));

    await callback({ ...TX, returnTo: '/fr/students' }, 'NEXT_LOCALE=fr');

    expect(console.warn).toHaveBeenCalledWith('Saving the login-page language failed', 500);
    const logged = JSON.stringify(vi.mocked(console.warn).mock.calls);
    expect(logged).not.toMatch(/Karim|Haddad|user-1|Bearer|ey[A-Za-z0-9_-]{10}/);
  });
});
