import { screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../../test/intl';
import { PlatformNav } from './PlatformNav';

const nav = vi.hoisted(() => ({ path: '' }));
vi.mock('next/navigation', () => ({ usePathname: () => nav.path }));
vi.mock('@/i18n/navigation', () => ({ Link: 'a' }));

it.each([
  ['/fr/platform/organizations', 'platform-nav-organizations'],
  ['/fr/platform/organizations/new', 'platform-nav-organizations'],
  ['/fr/platform/audit', 'platform-nav-audit'],
])('%s: marks the current page', (path, testId) => {
  nav.path = path;
  renderWithIntl(<PlatformNav />);
  const current = screen
    .getAllByRole('link')
    .filter((l) => l.getAttribute('aria-current') === 'page');
  expect(current.map((l) => l.dataset.testid)).toEqual([testId]);
});
