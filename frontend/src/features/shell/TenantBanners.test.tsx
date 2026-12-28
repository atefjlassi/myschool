import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../../test/intl';
import { meFixture, ORG_A_SUMMARY } from '../../../test/me-fixtures';
import { TenantBanners } from './TenantBanners';

const TODAY = '2026-12-15';
const nav = vi.hoisted(() => ({ path: '/' }));
vi.mock('@/i18n/navigation', () => ({ usePathname: () => nav.path }));

describe('TenantBanners (AC-8, AC-11)', () => {
  beforeEach(() => {
    nav.path = '/';
  });

  it('away from the home page: the suspension stays, the plan expiry does not', () => {
    nav.path = '/students';
    renderWithIntl(
      <TenantBanners
        me={meFixture({
          activeTenant: { ...ORG_A_SUMMARY, status: 'SUSPENDED' },
          activeTenantPlan: { maxStudents: 300, expiresOn: '2026-12-25' },
        })}
        today={TODAY}
      />,
    );
    expect(screen.getByTestId('banner-suspended')).toBeInTheDocument();
    expect(screen.queryByTestId('banner-plan-expiry')).not.toBeInTheDocument();
  });

  it('renders nothing for an active organization without a close expiry', () => {
    const { container } = renderWithIntl(
      <TenantBanners
        me={meFixture({ activeTenantPlan: { maxStudents: 300, expiresOn: '2027-06-30' } })}
        today={TODAY}
      />,
    );
    expect(container.querySelector('[role="status"]')).toBeNull();
  });

  it('fr: suspended banner for every role (role="status")', () => {
    renderWithIntl(
      <TenantBanners
        me={meFixture({
          roles: ['SECRETARY'],
          activeTenant: { ...ORG_A_SUMMARY, status: 'SUSPENDED' },
        })}
        today={TODAY}
      />,
    );
    expect(screen.getByTestId('banner-suspended')).toHaveTextContent(
      'Compte suspendu : consultation seule',
    );
    expect(screen.getByTestId('banner-suspended')).toHaveAttribute('role', 'status');
    expect(screen.queryByTestId('banner-plan-expiry')).not.toBeInTheDocument();
  });

  it('ar: suspended + plan expiry banners in Arabic, RTL, Latin digits', () => {
    renderWithIntl(
      <TenantBanners
        me={meFixture({
          activeTenant: { ...ORG_A_SUMMARY, status: 'SUSPENDED' },
          activeTenantPlan: { maxStudents: 300, expiresOn: '2026-12-25' },
        })}
        today={TODAY}
      />,
      'ar',
    );
    expect(screen.getByTestId('root')).toHaveAttribute('dir', 'rtl');
    expect(screen.getByTestId('banner-suspended')).toHaveTextContent('الحساب معلّق');
    const expiry = screen.getByTestId('banner-plan-expiry');
    expect(expiry).toHaveTextContent('ينتهي اشتراكك في');
    expect(expiry).toHaveTextContent('2026');
    expect(expiry.textContent).not.toMatch(/[٠-٩]/);
  });

  it('fr: owner sees "expires in N days" within 15 days, and "expired" after', () => {
    const { unmount } = renderWithIntl(
      <TenantBanners
        me={meFixture({ activeTenantPlan: { maxStudents: 300, expiresOn: '2026-12-25' } })}
        today={TODAY}
      />,
    );
    expect(screen.getByTestId('banner-plan-expiry')).toHaveTextContent(
      'Votre abonnement expire le 25 décembre 2026 (dans 10 jours)',
    );
    unmount();
    renderWithIntl(
      <TenantBanners
        me={meFixture({ activeTenantPlan: { maxStudents: 300, expiresOn: '2026-12-01' } })}
        today={TODAY}
      />,
    );
    expect(screen.getByTestId('banner-plan-expiry')).toHaveTextContent(
      'Votre abonnement a expiré le 1 décembre 2026',
    );
  });

  it('no plan (non-owners never receive activeTenantPlan) → no expiry banner', () => {
    renderWithIntl(
      <TenantBanners
        me={meFixture({ roles: ['TEACHER'], activeTenantPlan: null })}
        today={TODAY}
      />,
    );
    expect(screen.queryByTestId('banner-plan-expiry')).not.toBeInTheDocument();
  });
});
