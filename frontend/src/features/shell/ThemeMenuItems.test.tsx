import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { renderWithIntl } from '../../../test/intl';
import { UserMenu } from './UserMenu';
import { THEME_COOKIE, themeFrom } from './theme';

beforeEach(() => {
  document.documentElement.classList.remove('dark');
  document.cookie = `${THEME_COOKIE}=; path=/; max-age=0`;
});

describe.each([
  ['fr', 'Clair', 'Sombre'],
  ['ar', 'فاتح', 'داكن'],
] as const)('theme choice (%s)', (locale, light, dark) => {
  it('starts light, turns dark and back, and is remembered', async () => {
    const user = userEvent.setup();
    renderWithIntl(<UserMenu displayName="Sami" roleLabels="" />, locale);
    await user.click(screen.getByTestId('user-menu'));
    expect(await screen.findByRole('menuitemradio', { name: light })).toBeChecked();

    await user.click(screen.getByRole('menuitemradio', { name: dark }));
    expect(document.documentElement).toHaveClass('dark');
    expect(document.cookie).toContain(`${THEME_COOKIE}=dark`);
    expect(screen.getByRole('menuitemradio', { name: dark })).toBeChecked();

    await user.click(screen.getByRole('menuitemradio', { name: light }));
    expect(document.documentElement).not.toHaveClass('dark');
    expect(document.cookie).toContain(`${THEME_COOKIE}=light`);
  });

  it('shows the theme the server rendered', async () => {
    document.documentElement.classList.add('dark');
    const user = userEvent.setup();
    renderWithIntl(<UserMenu displayName="Sami" roleLabels="" />, locale);
    await user.click(screen.getByTestId('user-menu'));
    expect(await screen.findByRole('menuitemradio', { name: dark })).toBeChecked();
  });
});

it('themeFrom: anything but the exact value is light', () => {
  expect(themeFrom('dark')).toBe('dark');
  for (const value of [undefined, '', 'DARK', 'dark; path=/', '<script>']) {
    expect(themeFrom(value)).toBe('light');
  }
});
