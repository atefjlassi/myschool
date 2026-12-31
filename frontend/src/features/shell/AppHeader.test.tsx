import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../../test/intl';
import { meFixture, ORG_A_SUMMARY, ORG_B_SUMMARY } from '../../../test/me-fixtures';
import { AppHeader } from './AppHeader';
import { navItemsFor } from './nav-items';

vi.mock('./actions', () => ({ switchTenant: vi.fn(), setPreferredLocale: vi.fn() }));
vi.mock('@/i18n/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ replace: vi.fn() }),
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

function renderHeader(locale: 'fr' | 'ar', me = meFixture()) {
  return renderWithIntl(
    <AppHeader
      me={me}
      activeTenantId={me.activeTenant?.id ?? null}
      navItems={navItemsFor(me.roles)}
    />,
    locale,
  );
}

describe('AppHeader (AC-21)', () => {
  it('fr: organization name, language switch to Arabic, user menu with name + role, logout form', async () => {
    const user = userEvent.setup();
    const { container } = renderHeader('fr');

    expect(screen.getByTestId('header-organization')).toHaveTextContent('École Les Oliviers');
    expect(screen.getByTestId('language-switcher')).toHaveAccessibleName('العربية');
    expect(screen.queryByTestId('tenant-switcher')).not.toBeInTheDocument();
    const form = container.querySelector('form[action="/auth/logout"]');
    expect(form).toHaveAttribute('method', 'post');

    // Name and role are readable without opening the menu; the app name is in the sidebar.
    expect(screen.getByTestId('user-menu')).toHaveTextContent('Sami TrabelsiPromoteur');
    expect(screen.queryByText('MySchool')).not.toBeInTheDocument();

    await user.click(screen.getByTestId('user-menu'));
    expect(await screen.findByTestId('user-menu-name')).toHaveTextContent('Sami Trabelsi');
    expect(screen.getByTestId('user-menu-roles')).toHaveTextContent('Promoteur');
    expect(screen.getByTestId('logout')).toHaveTextContent('Se déconnecter');
    expect(screen.queryByTestId('platform-console-link')).not.toBeInTheDocument();
  });

  it('ar: Arabic organization name, RTL, Arabic labels, tenant switcher with 2 organizations', async () => {
    const user = userEvent.setup();
    renderHeader(
      'ar',
      meFixture({
        roles: ['SECRETARY'],
        organizations: [ORG_B_SUMMARY, ORG_A_SUMMARY],
        user: { ...meFixture().user, displayName: 'Karim Haddad' },
      }),
    );

    expect(screen.getByTestId('root')).toHaveAttribute('dir', 'rtl');
    expect(screen.getByTestId('header-organization')).toHaveTextContent('مدرسة الزياتين');
    expect(screen.getByTestId('language-switcher')).toHaveAccessibleName('Français');
    expect(screen.getByTestId('tenant-switcher')).toHaveAccessibleName('تغيير المؤسسة');
    expect(screen.getByTestId('mobile-nav-trigger')).toHaveAccessibleName('فتح القائمة');

    await user.click(screen.getByTestId('user-menu'));
    const menu = await screen.findByRole('menu');
    expect(within(menu).getByTestId('user-menu-roles')).toHaveTextContent('الكاتب');
    expect(within(menu).getByTestId('logout')).toHaveTextContent('تسجيل الخروج');
  });

  it('a teacher has one page: no menu button (F-111)', () => {
    renderHeader('fr', meFixture({ roles: ['TEACHER'] }));
    expect(screen.queryByTestId('mobile-nav-trigger')).not.toBeInTheDocument();
  });

  it('falls back to the French name in ar when the Arabic name is missing, and handles no tenant', () => {
    renderHeader('ar', meFixture({ activeTenant: { ...ORG_A_SUMMARY, legalNameAr: null } }));
    expect(screen.getByTestId('header-organization')).toHaveTextContent('École Les Oliviers');
  });

  it('shows "no organization" and the platform-admin label for an admin without tenant', async () => {
    const user = userEvent.setup();
    renderHeader(
      'fr',
      meFixture({
        activeTenant: null,
        roles: [],
        organizations: [],
        user: { ...meFixture().user, platformAdmin: true },
      }),
    );
    expect(screen.getByTestId('header-organization')).toHaveTextContent('Aucune organisation');
    await user.click(screen.getByTestId('user-menu'));
    expect(await screen.findByTestId('user-menu-roles')).toHaveTextContent(
      'Administrateur de la plateforme',
    );
    expect(screen.getByTestId('platform-console-link')).toHaveAttribute(
      'href',
      '/fr/platform/organizations',
    );
    expect(screen.getByTestId('platform-console-link')).toHaveTextContent('Console plateforme');
  });
});
