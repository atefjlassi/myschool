import { render, screen } from '@testing-library/react';
import { beforeEach, expect, it } from 'vitest';
import { BOARD_COOKIE } from './board-cookie';
import { Chalkboard } from './Chalkboard';

const board = () => screen.getByTestId('home-board');
const renderBoard = (today: string, writes: boolean) =>
  render(
    <Chalkboard today={today} writes={writes}>
      Bonjour
    </Chalkboard>,
  );

beforeEach(() => {
  document.cookie = `${BOARD_COOKIE}=; path=/; max-age=0`;
});

it('writes itself on the first visit of the day and remembers the day', () => {
  renderBoard('2026-12-22', true);
  expect(board()).toHaveAttribute('data-play');
  expect(document.cookie).toContain(`${BOARD_COOKIE}=2026-12-22`);
});

it('stays still when the server saw the cookie', () => {
  renderBoard('2026-12-22', false);
  expect(board()).not.toHaveAttribute('data-play');
});

it('stays still when an older copy of the page comes back the same day, not the next day', () => {
  renderBoard('2026-12-22', true).unmount();
  const again = renderBoard('2026-12-22', true);
  expect(board()).not.toHaveAttribute('data-play');
  again.unmount();
  renderBoard('2026-12-23', true);
  expect(board()).toHaveAttribute('data-play');
});
