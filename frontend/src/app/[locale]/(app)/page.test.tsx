// @vitest-environment node
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const deps = vi.hoisted(() => ({
  getMe: vi.fn(),
  fetchSetupProgress: vi.fn(),
  getHomeData: vi.fn(async () => ({})),
  loadHomeMoney: vi.fn(async () => []),
  loadMyClasses: vi.fn(async () => null),
  myClasses: vi.fn(() => null),
  boardCookie: undefined as string | undefined,
  dashboard: vi.fn<(props: { setup: unknown; today: string; boardWrites: boolean }) => null>(
    () => null,
  ),
  requireSession: vi.fn(async () => ({ accessToken: 't' })),
  redirect: vi.fn((url: string) => {
    throw Object.assign(new Error('NEXT_REDIRECT'), { digest: `NEXT_REDIRECT;replace;${url}` });
  }),
}));
vi.mock('@/features/me/data', () => ({ getMe: deps.getMe }));
vi.mock('@/features/setup/data', () => ({ fetchSetupProgress: deps.fetchSetupProgress }));
vi.mock('@/lib/auth/get-session', () => ({ requireSession: deps.requireSession }));
vi.mock('@/features/home/data', () => ({ getHomeData: deps.getHomeData }));
vi.mock('@/features/payments/tracking/data', () => ({ loadHomeMoney: deps.loadHomeMoney }));
vi.mock('@/features/teaching/data', () => ({ loadMyClasses: deps.loadMyClasses }));
vi.mock('@/features/teaching/components/MyClassesView', () => ({ MyClassesView: deps.myClasses }));
vi.mock('@/features/home/HomeBoard', () => ({ HomeBoard: () => null }));
vi.mock('@/features/home/HomeDashboard', () => ({ HomeDashboard: deps.dashboard }));
vi.mock('@/features/setup/ResumeSetupCard', () => ({ ResumeSetupCard: () => null }));
vi.mock('@/features/students/data', () => ({
  READ_ROLES: ['OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT'],
  requireStudentsAccess: async () => ({ session: {}, establishments: [] }),
}));
vi.mock('@/features/system/data', () => ({ getSystemInfo: async () => ({ version: '1' }) }));
vi.mock('@/features/shell/HomeContent', () => ({
  HomeContent: ({ dashboard }: { dashboard: React.ReactNode }) => dashboard,
}));
vi.mock('@/features/system/SystemInfoCard', () => ({ SystemInfoCard: () => null }));
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: () => (deps.boardCookie ? { value: deps.boardCookie } : undefined),
  }),
}));
vi.mock('next/navigation', () => ({
  redirect: deps.redirect,
  unstable_rethrow: (e: unknown) => {
    if (e instanceof Error && e.message === 'NEXT_REDIRECT') throw e;
  },
}));

const props = (locale = 'fr') =>
  ({
    params: Promise.resolve({ locale }),
    searchParams: Promise.resolve({}),
  }) as unknown as PageProps<'/[locale]'>;

const me = (roles: string[]) => ({ user: { id: 'u' }, roles, activeTenant: null });

describe('home page (F-101 AC-1a, F-102 AC-37)', () => {
  beforeEach(() => {
    deps.redirect.mockClear();
    deps.fetchSetupProgress.mockReset();
    deps.dashboard.mockClear();
    deps.boardCookie = undefined;
  });

  it('the chalk writes itself on the first visit of the day only', async () => {
    const { default: HomePage } = await import('./page');
    deps.fetchSetupProgress.mockResolvedValue({ completed: true });
    deps.getMe.mockResolvedValue({ ...me(['OWNER']), activeTenant: { id: 'o1' } });
    renderToStaticMarkup(await HomePage(props()));
    const { today, boardWrites } = deps.dashboard.mock.calls[0][0];
    expect(boardWrites).toBe(true);
    deps.boardCookie = today;
    renderToStaticMarkup(await HomePage(props()));
    expect(deps.dashboard.mock.calls[1][0].boardWrites).toBe(false);
  });

  it('AC-1a: unfinished setup gives a card to the owner and the director, never a redirect', async () => {
    const { default: HomePage } = await import('./page');
    const activeTenant = { id: 'o1' };
    const unfinished = { completed: false, nextStep: { step: 'LEVELS' } };
    deps.fetchSetupProgress.mockResolvedValue(unfinished);
    for (const role of ['OWNER', 'DIRECTOR']) {
      deps.dashboard.mockClear();
      deps.getMe.mockResolvedValue({ ...me([role]), activeTenant });
      renderToStaticMarkup(await HomePage(props('ar')));
      expect(deps.dashboard.mock.calls[0][0].setup).toBeTruthy();
    }
    deps.dashboard.mockClear();
    deps.fetchSetupProgress.mockResolvedValue({ completed: true, nextStep: null });
    renderToStaticMarkup(await HomePage(props()));
    expect(deps.dashboard.mock.calls[0][0].setup).toBeNull();
    // a secretary's setup progress is not even read
    deps.fetchSetupProgress.mockClear();
    deps.getMe.mockResolvedValue({ ...me(['SECRETARY']), activeTenant });
    await HomePage(props());
    expect(deps.fetchSetupProgress).not.toHaveBeenCalled();
    expect(deps.redirect).not.toHaveBeenCalled();
  });

  it('AC-37: the dashboard is loaded for the staff of an organization only', async () => {
    const { default: HomePage } = await import('./page');
    deps.getHomeData.mockClear();
    const activeTenant = { id: 'o1' };
    deps.getMe.mockResolvedValue({ ...me(['PARENT']), activeTenant });
    await HomePage(props());
    deps.getMe.mockResolvedValue(me(['SECRETARY'])); // no active organization
    await HomePage(props());
    expect(deps.getHomeData).not.toHaveBeenCalled();
    deps.getMe.mockResolvedValue({ ...me(['ACCOUNTANT']), activeTenant });
    await HomePage(props('ar'));
    expect(deps.getHomeData).toHaveBeenCalledWith({}, 'ar');
  });

  it('F-111 AC-11: "Mes classes" is the home page of a teacher without an office role', async () => {
    const { default: HomePage } = await import('./page');
    const activeTenant = { id: 'o1' };
    deps.getHomeData.mockClear();
    deps.getMe.mockResolvedValue({ ...me(['TEACHER']), activeTenant });
    renderToStaticMarkup(await HomePage(props()));
    expect(deps.myClasses).toHaveBeenCalledTimes(1);
    expect(deps.getHomeData).not.toHaveBeenCalled();
    deps.loadMyClasses.mockClear();
    deps.getMe.mockResolvedValue({ ...me(['TEACHER', 'SECRETARY']), activeTenant });
    renderToStaticMarkup(await HomePage(props()));
    expect(deps.loadMyClasses).not.toHaveBeenCalled();
    expect(deps.dashboard).toHaveBeenCalled();
  });

  it('a backend error never blocks the home page', async () => {
    deps.getMe.mockResolvedValue({ ...me(['OWNER']), activeTenant: { id: 'o1' } });
    deps.fetchSetupProgress.mockRejectedValue(new Error('boom'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { default: HomePage } = await import('./page');
    await expect(HomePage(props())).resolves.toBeTruthy();
  });

  it('a login redirect (401 from the API client) is not swallowed', async () => {
    deps.getMe.mockResolvedValue({ ...me(['OWNER']), activeTenant: { id: 'o1' } });
    deps.fetchSetupProgress.mockRejectedValue(
      Object.assign(new Error('NEXT_REDIRECT'), { digest: 'NEXT_REDIRECT;replace;/auth/login' }),
    );
    const { default: HomePage } = await import('./page');
    await expect(HomePage(props())).rejects.toMatchObject({
      digest: 'NEXT_REDIRECT;replace;/auth/login',
    });
    expect(deps.redirect).not.toHaveBeenCalled();
  });
});
