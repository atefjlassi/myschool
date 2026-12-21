import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../../test/intl';
import { ListFilters } from './components/ListFilters';

const search = vi.hoisted(() => ({ current: '' }));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(search.current),
}));
vi.mock('@/i18n/navigation', () => ({
  usePathname: () => '/students',
  useRouter: () => ({ replace: vi.fn() }),
}));

const ESTABLISHMENTS = [
  { id: 'e1', label: 'École' },
  { id: 'e2', label: 'Lycée' },
];

describe.each(['fr', 'ar'] as const)('ListFilters mobile toggle (%s)', (locale) => {
  it('search stays visible; filters fold behind an accessible toggle (hidden from md)', async () => {
    search.current = '';
    renderWithIntl(<ListFilters kind="students" establishments={ESTABLISHMENTS} />, locale);
    const toggle = screen.getByTestId('filters-toggle');
    const panel = screen.getByTestId('filters-panel');
    expect(screen.getByTestId('students-search')).toBeVisible();
    expect(toggle).toHaveClass('md:hidden');
    expect(toggle).toHaveAttribute('aria-controls', panel.id);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(panel).toHaveClass('hidden', 'md:flex');
    expect(screen.queryByTestId('filters-count')).not.toBeInTheDocument();

    await userEvent.setup().click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(panel).toHaveClass('flex');
    expect(panel).not.toHaveClass('hidden');
  });

  it('the toggle shows how many filters are active (visible count + spoken text)', () => {
    search.current = 'status=ARCHIVED&establishment=e2';
    renderWithIntl(<ListFilters kind="students" establishments={ESTABLISHMENTS} />, locale);
    expect(screen.getByTestId('filters-count')).toHaveTextContent('2');
    expect(screen.getByTestId('filters-toggle')).toHaveTextContent(
      locale === 'fr' ? '2 filtres actifs' : 'عاملا تصفية نشطان',
    );
  });

  it('families have no filters, hence no toggle', () => {
    search.current = '';
    renderWithIntl(<ListFilters kind="families" />, locale);
    expect(screen.queryByTestId('filters-toggle')).not.toBeInTheDocument();
  });
});
