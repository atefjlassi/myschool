// @vitest-environment node
import { NextRequest } from 'next/server';
import { ResponseBodyError } from 'openid-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fakeAccessToken,
  makeSession,
  ORG_A,
  ORG_B,
  stubAuthEnv,
  TEST_KEY,
} from '../test/auth-fixtures';
import { oidcSpies, tokenResponse } from '../test/oidc-mock';
import { resetOidcConfig } from '@/lib/auth/oidc';
import { sealSession, unsealSession } from '@/lib/auth/session';
import { proxy } from './proxy';

vi.mock('openid-client', async (importOriginal) =>
  (await import('../test/oidc-mock')).openidClientMock(importOriginal),
);

const now = () => Math.floor(Date.now() / 1000);

async function request(path: string, opts: { session?: object; cookies?: string[] } = {}) {
  const cookies = [...(opts.cookies ?? [])];
  if (opts.session) {
    cookies.push(`__Host-myschool_session=${await sealSession(opts.session as never, [TEST_KEY])}`);
  }
  return new NextRequest(`http://localhost:3000${path}`, {
    headers: cookies.length ? { cookie: cookies.join('; ') } : {},
  });
}

function invalidGrant() {
  return new ResponseBodyError('server responded with an error in the response body', {
    cause: { error: 'invalid_grant', error_description: 'Token is not active' },
    response: new Response(null, { status: 400 }),
  });
}

describe('proxy.ts', () => {
  beforeEach(() => {
    stubAuthEnv();
    resetOidcConfig();
    oidcSpies.refreshTokenGrant.mockReset();
  });
  afterEach(() => vi.unstubAllEnvs());

  describe('locale (AC-20)', () => {
    it('redirects / to the NEXT_LOCALE cookie locale', async () => {
      const res = await proxy(await request('/', { cookies: ['NEXT_LOCALE=ar'] }));
      expect(res.headers.get('location')).toBe('http://localhost:3000/ar');
    });

    it('redirects / to fr without (or with an invalid) cookie, ignoring Accept-Language', async () => {
      const session = `__Host-myschool_session=${await sealSession((await makeSession()) as never, [TEST_KEY])}`;
      const plain = new NextRequest('http://localhost:3000/', {
        headers: { 'accept-language': 'ar-TN,ar;q=0.9', cookie: session },
      });
      expect((await proxy(plain)).headers.get('location')).toBe('http://localhost:3000/fr');
      const bad = await proxy(
        new NextRequest('http://localhost:3000/', {
          headers: { cookie: `NEXT_LOCALE=en; ${session}` },
        }),
      );
      expect(bad.headers.get('location')).toBe('http://localhost:3000/fr');
    });

    it('without cookie nor session, / logs in first so the saved preference decides', async () => {
      const res = await proxy(await request('/'));
      expect(res.headers.get('location')).toBe('http://localhost:3000/auth/login');
    });

    it('pins the French-only platform console (F-004 §10.1)', async () => {
      const res = await proxy(await request('/ar/platform/audit?action=platform.access'));
      expect(res.headers.get('location')).toBe(
        'http://localhost:3000/fr/platform/audit?action=platform.access',
      );
      const other = await proxy(await request('/ar/platformx'));
      expect(other.headers.get('location')).not.toContain('/fr/platformx');
    });

    it('prefixes unlocalised paths with the default locale', async () => {
      const res = await proxy(await request('/students'));
      expect(res.headers.get('location')).toBe('http://localhost:3000/fr/students');
    });
  });

  describe('session (AC-15, AC-17, AC-18)', () => {
    it('redirects to login with returnTo when there is no session', async () => {
      const res = await proxy(await request('/ar/students?page=2'));
      expect(res.status).toBe(303);
      expect(res.headers.get('location')).toBe(
        'http://localhost:3000/auth/login?returnTo=%2Far%2Fstudents%3Fpage%3D2',
      );
      expect(res.headers.get('cache-control')).toBe('private, no-store');
    });

    it.each(['/fr/forbidden', '/ar/error', '/ar/forbidden'])(
      'lets the public page %s through without a session',
      async (path) => {
        const res = await proxy(await request(path));
        expect(res.headers.get('location')).toBeNull();
        expect(res.headers.get('x-middleware-next')).toBe('1');
        expect(res.headers.get('cache-control')).toBe('private, no-store');
      },
    );

    it.each(['/fr/error/x', '/fr/forbidden/details', '/fr/students/error', '/fr/errors'])(
      'public pages are exact matches: %s needs a session',
      async (path) => {
        const res = await proxy(await request(path));
        expect(res.headers.get('location')).toBe(
          `http://localhost:3000/auth/login?returnTo=${encodeURIComponent(path)}`,
        );
      },
    );

    describe('invitation pages (F-004 §6.6, §10.1)', () => {
      const TOKEN = 'dev-only-invitation-token-el-amal-owner-b00';

      it.each([`/fr/invitations/${TOKEN}`, `/ar/invitations/${TOKEN}`])(
        'the preview %s is public, no-store and strict-origin referrer',
        async (path) => {
          const res = await proxy(await request(path));
          expect(res.headers.get('location')).toBeNull();
          expect(res.headers.get('cache-control')).toBe('private, no-store');
          expect(res.headers.get('referrer-policy')).toBe('strict-origin');
        },
      );

      it('/accept needs a session (login, back to accept), still strict-origin referrer', async () => {
        const path = `/fr/invitations/${TOKEN}/accept`;
        const res = await proxy(await request(path));
        expect(res.headers.get('location')).toBe(
          `http://localhost:3000/auth/login?returnTo=${encodeURIComponent(path)}`,
        );
        expect(res.headers.get('referrer-policy')).toBe('strict-origin');
        const signedIn = await proxy(await request(path, { session: await makeSession() }));
        expect(signedIn.headers.get('location')).toBeNull();
        expect(signedIn.headers.get('referrer-policy')).toBe('strict-origin');
      });

      it.each(['/fr/invitations/short', `/fr/invitations/${TOKEN}x`, '/fr/invitations'])(
        'only well-formed tokens are public: %s needs a session',
        async (path) => {
          const res = await proxy(await request(path));
          expect(res.headers.get('location')).toContain('/auth/login');
        },
      );

      it('other pages keep the default referrer policy', async () => {
        const res = await proxy(await request('/fr/forbidden'));
        expect(res.headers.get('referrer-policy')).toBeNull();
      });
    });

    it('passes a valid session through, with no-store and the current path for returnTo', async () => {
      const res = await proxy(await request('/fr?x=1', { session: await makeSession() }));
      expect(res.headers.get('location')).toBeNull();
      expect(res.headers.get('cache-control')).toBe('private, no-store');
      expect(res.headers.get('x-middleware-request-x-myschool-path')).toBe('/fr?x=1');
      expect(res.headers.get('x-middleware-override-headers')).toContain('x-myschool-path');
      expect(oidcSpies.refreshTokenGrant).not.toHaveBeenCalled();
    });

    it('refreshes a token expiring within 60 s and rewrites the cookie (response + downstream request)', async () => {
      const session = await makeSession({ accessTokenExpiresAt: now() + 30 });
      const newAccess = await fakeAccessToken({ tenant_id: ORG_A });
      oidcSpies.refreshTokenGrant.mockResolvedValueOnce(
        tokenResponse({ access_token: newAccess, refresh_token: 'refresh-2' }),
      );

      const res = await proxy(await request('/fr', { session }));

      expect(oidcSpies.refreshTokenGrant.mock.calls[0][1]).toBe('refresh-1');
      expect(res.headers.get('location')).toBeNull();
      const cookie = res.cookies.get('__Host-myschool_session')!;
      expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: 'lax', path: '/' });
      const stored = await unsealSession(cookie.value, [TEST_KEY]);
      expect(stored).toMatchObject({
        accessToken: newAccess,
        refreshToken: 'refresh-2',
        idToken: 'id-token-1',
        activeTenantId: ORG_A,
      });
      expect(res.headers.get('x-middleware-request-cookie')).toContain(
        `__Host-myschool_session=${cookie.value}`,
      );
    });

    it('invalid_grant (revoked/expired refresh token) → cookie deleted + login', async () => {
      const session = await makeSession({ accessTokenExpiresAt: now() - 5 });
      oidcSpies.refreshTokenGrant.mockRejectedValueOnce(invalidGrant());

      const res = await proxy(await request('/fr/students', { session }));

      expect(res.headers.get('location')).toBe(
        'http://localhost:3000/auth/login?returnTo=%2Ffr%2Fstudents',
      );
      expect(res.cookies.get('__Host-myschool_session')).toMatchObject({ value: '', maxAge: 0 });
    });

    it('network error: continues while the token is valid, else the provider-unavailable page', async () => {
      oidcSpies.refreshTokenGrant.mockRejectedValue(new TypeError('fetch failed'));

      const stillValid = await proxy(
        await request('/fr', { session: await makeSession({ accessTokenExpiresAt: now() + 20 }) }),
      );
      expect(stillValid.headers.get('location')).toBeNull();

      const expired = await proxy(
        await request('/ar', { session: await makeSession({ accessTokenExpiresAt: now() - 1 }) }),
      );
      expect(expired.headers.get('location')).toBe(
        'http://localhost:3000/ar/error?code=auth.providerUnavailable',
      );
    });

    it('tenant changed by another session → saves it and redirects home with a notice (§6)', async () => {
      const session = await makeSession({ accessTokenExpiresAt: now() + 10 });
      oidcSpies.refreshTokenGrant.mockResolvedValueOnce(
        tokenResponse({ access_token: await fakeAccessToken({ tenant_id: ORG_B }) }),
      );

      const res = await proxy(await request('/ar/students', { session }));

      expect(res.headers.get('location')).toBe('http://localhost:3000/ar?tenantChanged=1');
      const stored = await unsealSession(res.cookies.get('__Host-myschool_session')!.value, [
        TEST_KEY,
      ]);
      expect(stored?.activeTenantId).toBe(ORG_B);
    });
  });
});
