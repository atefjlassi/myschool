// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ISSUER, stubAuthEnv, TEST_KEY } from '../../../../test/auth-fixtures';
import { oidcSpies } from '../../../../test/oidc-mock';
import { authTransactionSchema, unseal } from '@/lib/auth/session';
import { resetOidcConfig } from '@/lib/auth/oidc';
import { GET } from './route';

vi.mock('openid-client', async (importOriginal) =>
  (await import('../../../../test/oidc-mock')).openidClientMock(importOriginal),
);

function get(path: string, cookie?: string) {
  return new NextRequest(`http://localhost:3000${path}`, {
    headers: cookie ? { cookie } : {},
  });
}

describe('GET /auth/login (AC-15)', () => {
  beforeEach(() => {
    stubAuthEnv();
    resetOidcConfig();
  });
  afterEach(() => vi.unstubAllEnvs());

  it('redirects to the Keycloak authorization endpoint with PKCE S256, state, nonce and ui_locales', async () => {
    const res = await GET(get('/auth/login?returnTo=%2Far%2Fstudents', 'NEXT_LOCALE=ar'));

    expect(res.status).toBe(303);
    const location = new URL(res.headers.get('location')!);
    expect(`${location.origin}${location.pathname}`).toBe(`${ISSUER}/protocol/openid-connect/auth`);
    const q = location.searchParams;
    expect(q.get('client_id')).toBe('myschool-web');
    expect(q.get('response_type')).toBe('code');
    expect(q.get('redirect_uri')).toBe('http://localhost:3000/auth/callback');
    expect(q.get('scope')).toBe('openid profile email');
    expect(q.get('code_challenge_method')).toBe('S256');
    expect(q.get('code_challenge')).toMatch(/^[\w-]{43}$/);
    expect(q.get('ui_locales')).toBe('ar');
    // F-007 "CP4 rule after CP0": kc_locale on the authorization request is not persisted by
    // Keycloak, so it is not sent.
    expect(q.has('kc_locale')).toBe(false);
    expect(q.get('state')).toBeTruthy();
    expect(q.get('nonce')).toBeTruthy();
    expect(res.headers.get('cache-control')).toBe('private, no-store');

    // The transaction cookie carries the checks for the callback, encrypted.
    const cookie = res.cookies.get('__Host-myschool_auth')!;
    expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: 'lax', path: '/' });
    expect(cookie.maxAge).toBe(600);
    const tx = await unseal(cookie.value, [TEST_KEY], authTransactionSchema);
    expect(tx).toMatchObject({
      state: q.get('state'),
      nonce: q.get('nonce'),
      returnTo: '/ar/students',
      locale: 'ar',
    });
    expect(cookie.value).not.toContain(tx!.codeVerifier);
  });

  it('drops an unsafe returnTo (open redirect) and takes the locale from returnTo when no cookie', async () => {
    const evil = await GET(get('/auth/login?returnTo=https%3A%2F%2Fevil.example'));
    const evilTx = await unseal(
      evil.cookies.get('__Host-myschool_auth')!.value,
      [TEST_KEY],
      authTransactionSchema,
    );
    expect(evilTx?.returnTo).toBeNull();
    expect(new URL(evil.headers.get('location')!).searchParams.has('ui_locales')).toBe(false);

    const ar = await GET(get('/auth/login?returnTo=%2Far'));
    expect(new URL(ar.headers.get('location')!).searchParams.get('ui_locales')).toBe('ar');
  });

  it('sends the user to the translated error page when Keycloak discovery fails', async () => {
    oidcSpies.discovery.mockRejectedValueOnce(new TypeError('fetch failed'));
    const res = await GET(get('/auth/login', 'NEXT_LOCALE=ar'));

    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe(
      'http://localhost:3000/ar/error?code=auth.providerUnavailable',
    );
  });

  it('refuses a plain-http issuer that is not localhost', async () => {
    stubAuthEnv({ KEYCLOAK_ISSUER: 'http://keycloak.example/realms/myschool' });
    await expect(GET(get('/auth/login'))).rejects.toThrow('https');
  });
});
