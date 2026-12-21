import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../../test/intl';
import { NavList } from './NavList';
import { navItemsFor } from './nav-items';

const path = vi.hoisted(() => ({ current: '/' }));
vi.mock('@/i18n/navigation', () => ({
  usePathname: () => path.current,
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const items = navItemsFor(['OWNER']);

describe.each(['fr', 'ar'] as const)('NavList current page (%s)', (locale) => {
  it.each([
    ['/', 'home'],
    ['/students', 'students'],
    ['/students/0193b1c2-7a00-7000-8000-000000000c01', 'students'],
    ['/students/new', 'students'],
    ['/families/0193b1c2-7a00-7000-8000-000000000a01', 'families'],
    ['/settings/establishments/x/levels', 'settings'],
  ])('%s → only "%s" has aria-current="page" and the active style', (pathname, key) => {
    path.current = pathname;
    renderWithIntl(<NavList items={items} />, locale);
    const current = screen
      .getAllByRole('link')
      .filter((a) => a.getAttribute('aria-current') === 'page');
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveAttribute('data-testid', `nav-${key}`);
    expect(current[0]).toHaveClass('menu-item-active');
    expect(screen.getByTestId('nav-home')).toHaveClass(
      key === 'home' ? 'menu-item-active' : 'menu-item-inactive',
    );
  });

  it('inactive links keep a readable hover colour (no brand-50 text on brand-50)', () => {
    path.current = '/students';
    renderWithIntl(<NavList items={items} />, locale);
    const families = screen.getByTestId('nav-families');
    expect(families).toHaveClass('menu-item-inactive');
    expect(families.className).not.toMatch(/hover:text-accent(\s|$)/);
    expect(families).not.toHaveAttribute('aria-current');
  });
});
