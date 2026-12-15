// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ISSUER, makeSession, stubAuthEnv, TEST_KEY } from '../../../../test/auth-fixtures';
import { oidcSpies } from '../../../../test/oidc-mock';
import { resetOidcConfig } from '@/lib/auth/oidc';
import { sealSession } from '@/lib/auth/session';
import { POST } from './route';

vi.mock('openid-client', async (importOriginal) =>
  (await import('../../../../test/oidc-mock')).openidClientMock(importOriginal),
);

async function post(origin: string | null, withSession = true) {
  const headers: Record<string, string> = {};
  if (origin) headers.origin = origin;
  if (withSession) {
    headers.cookie = `__Host-myschool_session=${await sealSession(await makeSession(), [TEST_KEY])}`;
  }
  return new NextRequest('http://localhost:3000/auth/logout', { method: 'POST', headers });
}

describe('POST /auth/logout (AC-18)', () => {
  beforeEach(() => {
    stubAuthEnv();
    resetOidcConfig();
  });
  afterEach(() => vi.unstubAllEnvs());

  it('destroys the session and redirects to Keycloak end-session with id_token_hint', async () => {
    const res = await POST(await post('http://localhost:3000'));

    expect(res.status).toBe(303);
    const location = new URL(res.headers.get('location')!);
    expect(`${location.origin}${location.pathname}`).toBe(
      `${ISSUER}/protocol/openid-connect/logout`,
    );
    expect(location.searchParams.get('id_token_hint')).toBe('id-token-1');
    expect(location.searchParams.get('post_logout_redirect_uri')).toBe('http://localhost:3000/');
    const cleared = res.cookies.get('__Host-myschool_session')!;
    expect(cleared).toMatchObject({ value: '', maxAge: 0, secure: true, path: '/' });
    expect(res.headers.get('cache-control')).toBe('private, no-store');
  });

  it('uses client_id when there is no session', async () => {
    const res = await POST(await post('http://localhost:3000', false));
    const location = new URL(res.headers.get('location')!);
    expect(location.searchParams.get('client_id')).toBe('myschool-web');
    expect(location.searchParams.has('id_token_hint')).toBe(false);
  });

  it.each([null, 'https://evil.example', 'http://localhost:3001'])(
    'rejects a cross-origin or Origin-less POST (%s) without touching the session',
    async (origin) => {
      const res = await POST(await post(origin));
      expect(res.status).toBe(403);
      expect(res.cookies.get('__Host-myschool_session')).toBeUndefined();
    },
  );

  it('still ends the local session when Keycloak is unreachable', async () => {
    oidcSpies.discovery.mockRejectedValueOnce(new TypeError('fetch failed'));
    const res = await POST(await post('http://localhost:3000'));
    expect(res.headers.get('location')).toBe('http://localhost:3000/');
    expect(res.cookies.get('__Host-myschool_session')?.maxAge).toBe(0);
  });
});
