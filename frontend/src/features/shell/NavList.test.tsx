import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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

const owner = navItemsFor(['OWNER']);
const director = navItemsFor(['DIRECTOR']);
const currentLinks = () =>
  screen.getAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page');

beforeEach(() => {
  path.current = '/';
});

describe.each(['fr', 'ar'] as const)('NavList (%s)', (locale) => {
  it.each([
    ['/', 'nav-home'],
    ['/students', 'nav-students'],
    ['/students/0193b1c2-7a00-7000-8000-000000000c01', 'nav-students'],
    ['/students/new', 'nav-students'],
    ['/families/0193b1c2-7a00-7000-8000-000000000a01', 'nav-students'],
    ['/classes/e1/y1/c1', 'nav-classes'],
    ['/settings/organization', 'nav-settings-organization'],
    ['/settings/establishments/x/levels', 'nav-settings-establishments'],
    ['/settings/staff', 'nav-settings-staff'],
  ])('%s → only "%s" is the current page, with the active style', (pathname, testId) => {
    path.current = pathname;
    renderWithIntl(<NavList items={owner} />, locale);
    const current = currentLinks();
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveAttribute('data-testid', testId);
    expect(current[0]).toHaveAttribute('data-active');
  });

  it('the submenu is closed outside Settings and opens and closes on click', async () => {
    const user = userEvent.setup();
    renderWithIntl(<NavList items={owner} />, locale);
    const toggle = screen.getByRole('button', {
      name: locale === 'fr' ? 'Paramètres' : 'الإعدادات',
    });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('nav-settings-matricules')).not.toBeInTheDocument();

    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('nav-settings-matricules')).toHaveAttribute(
      'href',
      '/settings/matricules',
    );
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('collapsed: icons keep their name, Settings is a link and nothing expands', async () => {
    const user = userEvent.setup();
    path.current = '/settings/matricules';
    renderWithIntl(<NavList items={owner} collapsed />, locale);
    const students = screen.getByRole('link', { name: locale === 'fr' ? 'Élèves' : 'التلاميذ' });
    await user.hover(students);
    expect(await screen.findByText(students.textContent!, { ignore: 'a *' })).toBeVisible();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByTestId('nav-settings')).toHaveAttribute('href', '/settings');
    expect(currentLinks()).toHaveLength(1);
    expect(currentLinks()[0]).toHaveAttribute('data-testid', 'nav-settings');
  });

  it('a director gets the schools and the staff (F-107)', () => {
    path.current = '/settings/staff/u1';
    renderWithIntl(<NavList items={director} />, locale);
    expect(currentLinks().map((a) => a.dataset.testid)).toEqual(['nav-settings-staff']);
    expect(screen.getByTestId('nav-settings-staff')).toHaveTextContent(
      locale === 'fr' ? 'Personnel' : 'الموظفون',
    );
    expect(screen.getByTestId('nav-settings-establishments')).toBeInTheDocument();
    expect(screen.queryByTestId('nav-settings-organization')).not.toBeInTheDocument();
  });
});

it('a closed submenu still shows that the current page is inside it', async () => {
  const user = userEvent.setup();
  path.current = '/settings/matricules';
  renderWithIntl(<NavList items={owner} />);
  await user.click(screen.getByTestId('nav-settings'));
  expect(screen.getByTestId('nav-settings')).toHaveAttribute('data-active');
});

it('calls onNavigate for links (the phone menu closes), not when a submenu opens', async () => {
  const user = userEvent.setup();
  const onNavigate = vi.fn();
  renderWithIntl(<NavList items={owner} onNavigate={onNavigate} />);
  await user.click(screen.getByTestId('nav-settings'));
  expect(onNavigate).not.toHaveBeenCalled();
  await user.click(screen.getByTestId('nav-settings-matricules'));
  expect(onNavigate).toHaveBeenCalledOnce();
});
