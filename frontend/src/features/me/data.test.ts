// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeSession, ORG_A } from '../../../test/auth-fixtures';

const requireSession = vi.hoisted(() => vi.fn());
vi.mock('@/lib/auth/get-session', () => ({
  requireSession,
  currentPath: async () => null,
  loginPath: () => '/auth/login',
}));
vi.mock('next/navigation', () => ({ redirect: vi.fn() }));
vi.mock('next-intl/server', () => ({ getLocale: async () => 'fr' }));

const fetchMock = vi.fn<typeof fetch>();
const ME = {
  user: {
    id: 'u1',
    displayName: 'Sami Trabelsi',
    email: 'owner.a@myschool.local',
    preferredLocale: 'fr',
    platformAdmin: false,
  },
  activeTenant: {
    id: ORG_A,
    legalNameFr: 'École Les Oliviers',
    legalNameAr: 'مدرسة الزياتين',
    status: 'ACTIVE',
  },
  roles: ['OWNER'],
  organizations: [{ id: ORG_A, legalNameFr: 'École Les Oliviers', status: 'ACTIVE' }],
  establishments: [],
};

describe('features/me/data (AC-22)', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('BACKEND_URL', 'http://backend.test');
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('fetchMe calls GET /api/v1/me with the session token and returns the contract body', async () => {
    fetchMock.mockResolvedValueOnce(Response.json(ME));
    const { fetchMe } = await import('./data');

    await expect(fetchMe(await makeSession({ accessToken: 'tok' }))).resolves.toEqual(ME);
    const request = fetchMock.mock.calls[0][0] as Request;
    expect(request.url).toBe('http://backend.test/api/v1/me');
    expect(request.headers.get('authorization')).toBe('Bearer tok');
  });

  it('getMe uses the request session', async () => {
    requireSession.mockResolvedValueOnce(await makeSession({ accessToken: 'from-cookie' }));
    fetchMock.mockResolvedValueOnce(Response.json(ME));
    const { getMe } = await import('./data');

    await expect(getMe()).resolves.toMatchObject({ roles: ['OWNER'] });
    expect((fetchMock.mock.calls[0][0] as Request).headers.get('authorization')).toBe(
      'Bearer from-cookie',
    );
  });

  it('throws an ApiError with the ProblemDetail code on failure', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json(
        { type: 'about:blank', title: 'x', status: 500, code: 'server.error' },
        { status: 500 },
      ),
    );
    const { fetchMe } = await import('./data');

    await expect(fetchMe(await makeSession())).rejects.toMatchObject({
      name: 'ApiError',
      status: 500,
      code: 'server.error',
    });
  });
});
