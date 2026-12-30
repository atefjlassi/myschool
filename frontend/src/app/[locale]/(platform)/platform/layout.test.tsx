// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { meFixture } from '../../../../../test/me-fixtures';

const deps = vi.hoisted(() => ({
  requireSession: vi.fn(),
  currentPath: vi.fn(),
  getMe: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw Object.assign(new Error('NEXT_REDIRECT'), { url });
  }),
}));
vi.mock('@/lib/auth/get-session', () => ({
  requireSession: deps.requireSession,
  currentPath: deps.currentPath,
}));
vi.mock('@/features/me/data', () => ({ getMe: deps.getMe }));
vi.mock('next/navigation', () => ({ redirect: deps.redirect }));
vi.mock('next-intl/server', () => ({
  setRequestLocale: vi.fn(),
  getTranslations: async () => (key: string) => key,
}));
vi.mock('@/features/shell/UserMenu', () => ({ UserMenu: () => null }));
vi.mock('@/features/platform/PlatformNav', () => ({ PlatformNav: () => null }));

async function render(locale: string) {
  const { default: PlatformLayout } = await import('./layout');
  return PlatformLayout({ children: null, params: Promise.resolve({ locale }) } as never);
}

describe('(platform) layout guard (AC-12, §10.1)', () => {
  beforeEach(() => {
    deps.redirect.mockClear();
    deps.requireSession.mockResolvedValue({});
  });

  it('platformAdmin=false → forbidden page, nothing rendered', async () => {
    deps.getMe.mockResolvedValue(meFixture());
    await expect(render('fr')).rejects.toThrow('NEXT_REDIRECT');
    expect(deps.redirect).toHaveBeenCalledWith('/fr/forbidden');
  });

  it('no session → requireSession redirects to login before anything else', async () => {
    deps.requireSession.mockRejectedValue(new Error('NEXT_REDIRECT'));
    await expect(render('fr')).rejects.toThrow('NEXT_REDIRECT');
    expect(deps.getMe).not.toHaveBeenCalled();
  });

  it('Arabic URL → same console page in French', async () => {
    deps.getMe.mockResolvedValue(
      meFixture({ user: { ...meFixture().user, platformAdmin: true }, roles: [] }),
    );
    deps.currentPath.mockResolvedValue('/ar/platform/audit?action=platform.access');
    await expect(render('ar')).rejects.toThrow('NEXT_REDIRECT');
    expect(deps.redirect).toHaveBeenCalledWith('/fr/platform/audit?action=platform.access');
  });

  it('platform admin in fr → renders the console frame', async () => {
    deps.getMe.mockResolvedValue(
      meFixture({ user: { ...meFixture().user, platformAdmin: true }, roles: [] }),
    );
    await expect(render('fr')).resolves.toBeTruthy();
    expect(deps.redirect).not.toHaveBeenCalled();
  });
});
