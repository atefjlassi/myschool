import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fr from '../../../messages/fr.json';
import { renderWithIntl } from '../../../test/intl';
import { announceNavigationStart } from '@/lib/navigation-start';
import { ListFilters } from './components/ListFilters';

const nav = vi.hoisted(() => ({ search: '', replace: vi.fn() }));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(nav.search),
}));
vi.mock('@/i18n/navigation', () => ({
  usePathname: () => '/students',
  useRouter: () => ({ replace: nav.replace }),
}));

const ESTABLISHMENTS = [
  { id: 'e1', label: 'École' },
  { id: 'e2', label: 'Lycée' },
];

beforeEach(() => {
  nav.search = '';
  nav.replace.mockClear();
});

describe.each(['fr', 'ar'] as const)('ListFilters toggle (%s)', (locale) => {
  it('search stays visible; filters fold behind an accessible toggle', async () => {
    renderWithIntl(<ListFilters kind="students" establishments={ESTABLISHMENTS} />, locale);
    const toggle = screen.getByTestId('filters-toggle');
    const panel = screen.getByTestId('filters-panel');
    expect(screen.getByTestId('students-search')).toBeVisible();
    expect(toggle).toHaveAttribute('aria-controls', panel.id);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(panel).toHaveClass('hidden');
    expect(screen.queryByTestId('filters-count')).not.toBeInTheDocument();
    expect(screen.queryByTestId('filter-chips')).not.toBeInTheDocument();

    await userEvent.setup().click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(panel).toHaveClass('flex');
    expect(panel).not.toHaveClass('hidden');
  });

  it('the toggle shows how many filters are active, the tab not counted', () => {
    nav.search = 'status=ARCHIVED&establishment=e2&age=12-14';
    renderWithIntl(<ListFilters kind="students" establishments={ESTABLISHMENTS} />, locale);
    expect(screen.getByTestId('filters-count')).toHaveTextContent('2');
    expect(screen.getByTestId('filters-toggle')).toHaveTextContent(
      locale === 'fr' ? '2 filtres actifs' : 'عاملا تصفية نشطان',
    );
    expect(screen.getByTestId('chip-age')).toHaveTextContent(
      locale === 'fr' ? 'Âge : 12 à 14 ans' : 'العمر: من 12 إلى 14 سنة',
    );
  });
});

describe('ListFilters', () => {
  it('a filter keeps the tab and the search, and goes back to page 1', async () => {
    nav.search = 'status=INCOMPLETE&q=ben&page=3&done=deleted';
    renderWithIntl(<ListFilters kind="students" establishments={ESTABLISHMENTS} />);
    await userEvent.setup().selectOptions(screen.getByTestId('students-age'), 'under6');
    expect(nav.replace).toHaveBeenCalledWith('/students?status=INCOMPLETE&q=ben&age=under6', {
      scroll: false,
    });
  });

  it('level then class before the page answers: both are kept (F-103 AC-18)', async () => {
    const props = {
      levels: [{ value: 'k5', label: '5ème année' }],
      classes: [{ value: 'c1', label: '5B1' }],
    };
    renderWithIntl(<ListFilters kind="students" {...props} />);
    const user = userEvent.setup();
    await user.selectOptions(screen.getByTestId('students-level'), 'k5');
    await user.selectOptions(screen.getByTestId('students-class'), 'without');
    expect(nav.replace).toHaveBeenLastCalledWith('/students?level=k5&class=without', {
      scroll: false,
    });
    // "Non inscrits" have no level; choosing a level again leaves that filter.
    await user.selectOptions(screen.getByTestId('students-class'), 'none');
    expect(nav.replace).toHaveBeenLastCalledWith('/students?class=none', { scroll: false });
    await user.selectOptions(screen.getByTestId('students-level'), 'k5');
    expect(nav.replace).toHaveBeenLastCalledWith('/students?level=k5', { scroll: false });
  });

  it('a chip removes its filter; "Tout effacer" removes the filters only', async () => {
    nav.search = 'status=ALL&q=ben&establishment=e1&gender=FEMALE';
    renderWithIntl(<ListFilters kind="students" establishments={ESTABLISHMENTS} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Retirer le filtre Sexe : Fille' }));
    expect(nav.replace).toHaveBeenLastCalledWith('/students?status=ALL&q=ben&establishment=e1', {
      scroll: false,
    });
    expect(screen.getByRole('search')).toHaveFocus();
    await user.click(screen.getByTestId('chips-clear'));
    expect(nav.replace).toHaveBeenLastCalledWith('/students?status=ALL&q=ben', { scroll: false });
  });

  it('an unknown value in the URL is not shown as a filter', () => {
    nav.search = 'establishment=other&age=7&gender=X';
    renderWithIntl(<ListFilters kind="students" establishments={ESTABLISHMENTS} />);
    expect(screen.queryByTestId('filter-chips')).not.toBeInTheDocument();
    expect(screen.getByTestId('students-age')).toHaveValue('');
  });

  it('families filter by establishment only, from two establishments', () => {
    const { unmount } = renderWithIntl(
      <ListFilters kind="families" establishments={ESTABLISHMENTS} />,
    );
    expect(screen.getByTestId('families-establishment')).toBeInTheDocument();
    expect(screen.getByTestId('filters-panel')).toHaveClass('flex');
    expect(screen.queryByTestId('filters-toggle')).not.toBeInTheDocument();
    expect(screen.queryByTestId('families-age')).not.toBeInTheDocument();
    unmount();
    renderWithIntl(<ListFilters kind="families" establishments={[ESTABLISHMENTS[0]]} />);
    expect(screen.queryByTestId('filters-toggle')).not.toBeInTheDocument();
  });

  describe('a navigation started while a search is pending (BUG-003)', () => {
    const ui = () => (
      <NextIntlClientProvider locale="fr" messages={fr}>
        <ListFilters kind="families" />
      </NextIntlClientProvider>
    );
    const type = (value: string) =>
      fireEvent.change(screen.getByTestId('families-search'), { target: { value } });
    const wait = () => act(() => vi.advanceTimersByTime(1_000));
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());

    it.each(['push', 'replace', 'traverse'] as const)('%s wins over the search', (kind) => {
      render(ui());
      type('ben');
      announceNavigationStart('/fr/students/1', kind);
      wait();
      expect(nav.replace).not.toHaveBeenCalled();
    });

    it('a link to the page already shown does not stop the search', () => {
      render(ui());
      type('ben');
      announceNavigationStart(location.href, 'push');
      wait();
      expect(nav.replace).toHaveBeenCalledOnce();
    });

    it('another tab of the list opens first, then the search applies to it', () => {
      const { rerender } = render(ui());
      type('ben');
      announceNavigationStart('/fr/students?status=ALL', 'push');
      wait();
      nav.search = 'status=ALL';
      rerender(ui());
      wait();
      expect(nav.replace).toHaveBeenCalledExactlyOnceWith('/students?status=ALL&q=ben', {
        scroll: false,
      });
    });

    it('"Effacer la recherche" drops the pending search', () => {
      nav.search = 'q=be';
      const { rerender } = render(ui());
      type('ben');
      announceNavigationStart('/fr/students', 'push');
      nav.search = '';
      rerender(ui());
      wait();
      expect(nav.replace).not.toHaveBeenCalled();
      expect(screen.getByTestId('families-search')).toHaveValue('');
    });
  });

  it('the box follows a search cleared from outside, but not its own late answer', () => {
    vi.useFakeTimers();
    try {
      const ui = () => (
        <NextIntlClientProvider locale="fr" messages={fr}>
          <ListFilters kind="students" />
        </NextIntlClientProvider>
      );
      const { rerender } = render(ui());
      const box = screen.getByTestId('students-search');
      fireEvent.change(box, { target: { value: 'be' } });
      act(() => vi.advanceTimersByTime(300));
      expect(nav.replace).toHaveBeenLastCalledWith('/students?q=be', { scroll: false });
      fireEvent.change(box, { target: { value: 'ben' } });
      nav.search = 'q=be';
      rerender(ui());
      expect(box).toHaveValue('ben');

      nav.search = '';
      rerender(ui());
      expect(box).toHaveValue('');
    } finally {
      vi.useRealTimers();
    }
  });
});
