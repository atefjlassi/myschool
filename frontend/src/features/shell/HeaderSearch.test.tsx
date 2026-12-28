import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../../test/intl';
import { HeaderSearch } from './HeaderSearch';

const nav = vi.hoisted(() => ({ path: '/classes' }));
vi.mock('@/i18n/navigation', () => ({
  usePathname: () => nav.path,
  Link: ({ prefetch, ...props }: React.ComponentProps<'a'> & { prefetch?: boolean }) => {
    void prefetch;
    return <a {...props} />;
  },
}));

const shortcut = (over: KeyboardEventInit = { ctrlKey: true }) =>
  fireEvent.keyDown(window, { key: 'k', ...over });

describe('HeaderSearch', () => {
  beforeEach(() => {
    nav.path = '/classes';
  });

  it('searches the students of every status, in the language of the page', () => {
    const { container } = renderWithIntl(<HeaderSearch />, 'ar');
    const form = container.querySelector('form')!;
    expect(form).toHaveAttribute('action', '/ar/students');
    expect(form).toHaveAttribute('method', 'get');
    expect(new FormData(form).get('status')).toBe('ALL');
    expect(screen.getByLabelText('بحث عن تلميذ', { selector: 'input' })).toHaveAttribute(
      'name',
      'q',
    );
  });

  it.each([{ ctrlKey: true }, { metaKey: true }])('takes the focus on %o + K', (keys) => {
    renderWithIntl(<HeaderSearch />);
    fireEvent.keyDown(window, { key: 'k' });
    expect(screen.getByTestId('header-search-input')).not.toHaveFocus();
    // `false`: the browser does not use the shortcut for itself.
    expect(shortcut(keys)).toBe(false);
    expect(screen.getByTestId('header-search-input')).toHaveFocus();
  });

  it('leaves the shortcut alone behind an open dialog', () => {
    renderWithIntl(
      <div aria-hidden="true">
        <HeaderSearch />
      </div>,
    );
    expect(shortcut()).toBe(true);
    expect(screen.getByTestId('header-search-input')).not.toHaveFocus();
  });

  it.each([
    ['/', 'home-search'],
    ['/students', 'students-search'],
  ])('on %s, which has its own search, the shortcut goes there', (path, id) => {
    nav.path = path;
    renderWithIntl(
      <>
        <HeaderSearch />
        <input id={id} />
      </>,
    );
    expect(screen.queryByTestId('header-search')).not.toBeInTheDocument();
    shortcut();
    expect(screen.getByRole('textbox')).toHaveFocus();
  });
});
