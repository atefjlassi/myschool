// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeSession } from '../../../test/auth-fixtures';

const redirectMock = vi.hoisted(() =>
  vi.fn((url: string) => {
    throw Object.assign(new Error('NEXT_REDIRECT'), { url });
  }),
);
vi.mock('next/navigation', () => ({ redirect: redirectMock }));
vi.mock('next-intl/server', () => ({ getLocale: async () => 'ar' }));
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ 'x-myschool-path': '/ar/students?page=2' }),
}));

const fetchMock = vi.fn<typeof fetch>();

function problem(status: number, code: string) {
  return new Response(JSON.stringify({ type: 'about:blank', title: 'x', status, code }), {
    status,
    headers: { 'Content-Type': 'application/problem+json' },
  });
}

describe('apiFor (AC-19)', () => {
  beforeEach(() => {
    vi.stubEnv('BACKEND_URL', 'http://backend.test');
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    redirectMock.mockClear();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("sends the user's bearer token to the backend", async () => {
    const session = await makeSession({ accessToken: 'access-xyz' });
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 200 }));
    const { apiFor } = await import('./client');

    await apiFor(session).GET('/api/v1/me');

    const request = fetchMock.mock.calls[0][0] as Request;
    expect(request.url).toBe('http://backend.test/api/v1/me');
    expect(request.headers.get('authorization')).toBe('Bearer access-xyz');
  });

  it('401 → re-login, back to the current page', async () => {
    fetchMock.mockResolvedValueOnce(problem(401, 'auth.unauthenticated'));
    const { apiFor } = await import('./client');

    await expect(apiFor(await makeSession()).GET('/api/v1/me')).rejects.toThrow('NEXT_REDIRECT');
    expect(redirectMock).toHaveBeenCalledWith('/auth/login?returnTo=%2Far%2Fstudents%3Fpage%3D2');
  });

  it('403 → translated forbidden page of the current locale', async () => {
    fetchMock.mockResolvedValueOnce(problem(403, 'auth.forbidden'));
    const { apiFor } = await import('./client');

    await expect(apiFor(await makeSession()).GET('/api/v1/me')).rejects.toThrow('NEXT_REDIRECT');
    expect(redirectMock).toHaveBeenCalledWith('/ar/forbidden');
  });

  it('a 403 code handled by the caller is returned, not redirected', async () => {
    fetchMock.mockResolvedValueOnce(problem(403, 'tenant.forbidden'));
    const { apiFor } = await import('./client');

    const { error, response } = await apiFor(await makeSession(), {
      handledForbiddenCodes: ['tenant.forbidden'],
    }).POST('/api/v1/me/active-tenant', { body: { organizationId: 'x' } });

    expect(response.status).toBe(403);
    expect(error).toMatchObject({ code: 'tenant.forbidden' });
    expect(redirectMock).not.toHaveBeenCalled();
  });

  it('creates a separate client per session (no shared token)', async () => {
    fetchMock.mockImplementation(async () => new Response('{}', { status: 200 }));
    const { apiFor } = await import('./client');
    await apiFor(await makeSession({ accessToken: 'token-a' })).GET('/api/v1/me');
    await apiFor(await makeSession({ accessToken: 'token-b' })).GET('/api/v1/me');

    const auth = fetchMock.mock.calls.map((c) => (c[0] as Request).headers.get('authorization'));
    expect(auth).toEqual(['Bearer token-a', 'Bearer token-b']);
  });
});
