import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../../test/intl';
import { LanguageSwitcher } from './LanguageSwitcher';

const mocks = vi.hoisted(() => ({ setPreferredLocale: vi.fn(), replace: vi.fn() }));
vi.mock('./actions', () => ({ setPreferredLocale: mocks.setPreferredLocale }));
vi.mock('@/i18n/navigation', () => ({
  usePathname: () => '/students',
  useRouter: () => ({ replace: mocks.replace }),
}));

describe('LanguageSwitcher (AC-20, F-007 review: identity provider down)', () => {
  beforeEach(() => {
    mocks.setPreferredLocale.mockReset();
    mocks.replace.mockReset();
  });

  it('fr → ar: saves the preference, then opens the same page in Arabic', async () => {
    mocks.setPreferredLocale.mockResolvedValueOnce(null);
    renderWithIntl(<LanguageSwitcher />, 'fr');

    await userEvent.click(screen.getByTestId('language-switcher'));

    expect(mocks.setPreferredLocale).toHaveBeenCalledWith('ar');
    expect(mocks.replace).toHaveBeenCalledWith('/students', { locale: 'ar' });
    expect(screen.queryByTestId('language-switch-error')).toBeNull();
  });

  it('shows both languages with a name; the current one is marked and does nothing (IMP-005)', async () => {
    renderWithIntl(<LanguageSwitcher />, 'fr');

    const current = screen.getByRole('button', { name: 'Français' });
    expect(current).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('button', { name: 'العربية' })).not.toHaveAttribute('aria-current');
    await userEvent.click(current);

    expect(mocks.setPreferredLocale).not.toHaveBeenCalled();
  });

  it.each([
    ['fr', 'ar', "Le service d'identité est indisponible. Réessayez dans quelques instants."],
    ['ar', 'fr', 'خدمة الهوية غير متاحة. حاول مرة أخرى بعد قليل.'],
  ] as const)(
    '%s: 503 identity.providerUnavailable keeps the language and shows the message',
    async (locale, target, message) => {
      mocks.setPreferredLocale.mockResolvedValueOnce({ code: 'identity.providerUnavailable' });
      renderWithIntl(<LanguageSwitcher />, locale);

      await userEvent.click(screen.getByTestId('language-switcher'));

      expect(mocks.setPreferredLocale).toHaveBeenCalledWith(target);
      expect(await screen.findByRole('alert')).toHaveTextContent(message);
      expect(mocks.replace).not.toHaveBeenCalled();
    },
  );

  it('a failed action call (network) still switches: best effort', async () => {
    mocks.setPreferredLocale.mockRejectedValueOnce(new Error('network'));
    renderWithIntl(<LanguageSwitcher />, 'ar');

    await userEvent.click(screen.getByTestId('language-switcher'));

    expect(mocks.replace).toHaveBeenCalledWith('/students', { locale: 'fr' });
  });
});
