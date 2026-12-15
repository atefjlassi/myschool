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
