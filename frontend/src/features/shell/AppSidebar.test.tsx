import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../../test/intl';
import { AppSidebar } from './AppSidebar';
import { navItemsFor } from './nav-items';
import { isSidebarCollapsed, SIDEBAR_COOKIE } from './sidebar-state';

vi.mock('@/i18n/navigation', () => ({
  usePathname: () => '/students',
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const items = navItemsFor(['OWNER']);

beforeEach(() => {
  document.cookie = `${SIDEBAR_COOKIE}=; path=/; max-age=0`;
});

describe('AppSidebar', () => {
  it.each([
    ['fr', 'Réduire le menu', 'Agrandir le menu'],
    ['ar', 'تصغير القائمة', 'توسيع القائمة'],
  ] as const)('%s: collapses, remembers it, and expands again', async (locale, less, more) => {
    const user = userEvent.setup();
    renderWithIntl(<AppSidebar items={items} />, locale);
    expect(screen.getByText('MySchool')).toBeInTheDocument();
    expect(screen.getByTestId('app-sidebar')).toHaveAttribute('data-collapsed', 'false');

    await user.click(screen.getByRole('button', { name: less }));
    expect(screen.getByTestId('app-sidebar')).toHaveAttribute('data-collapsed', 'true');
    expect(document.cookie).toContain(`${SIDEBAR_COOKIE}=collapsed`);

    await user.click(screen.getByRole('button', { name: more }));
    expect(screen.getByTestId('app-sidebar')).toHaveAttribute('data-collapsed', 'false');
    expect(document.cookie).toContain(`${SIDEBAR_COOKIE}=expanded`);
  });

  it('starts collapsed when the server read the preference', () => {
    renderWithIntl(<AppSidebar items={items} defaultCollapsed />);
    expect(screen.getByTestId('app-sidebar')).toHaveAttribute('data-collapsed', 'true');
    expect(screen.getByTestId('nav-students')).toHaveAttribute('aria-current', 'page');
  });
});

it('isSidebarCollapsed: only the exact value collapses', () => {
  expect(isSidebarCollapsed('collapsed')).toBe(true);
  for (const value of [undefined, '', 'expanded', 'true']) {
    expect(isSidebarCollapsed(value)).toBe(false);
  }
});
