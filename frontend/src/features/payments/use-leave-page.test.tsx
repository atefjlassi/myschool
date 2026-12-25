import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useLeavePage } from './use-leave-page';

const render = () =>
  renderHook(({ dirty }) => useLeavePage(dirty), { initialProps: { dirty: false } });
/** The Back button of the browser. */
const goBack = window.history.back.bind(window.history);
const back = async () => {
  const popped = new Promise((resolve) =>
    window.addEventListener('popstate', resolve, { once: true }),
  );
  goBack();
  await act(() => popped);
};

afterEach(() => vi.restoreAllMocks());

describe('useLeavePage and Back (choice 13)', () => {
  it('adds one history entry, however often the form is emptied and typed again', () => {
    const push = vi.spyOn(window.history, 'pushState');
    const { rerender } = render();
    for (const dirty of [true, false, true, false, true]) rerender({ dirty });
    expect(push).toHaveBeenCalledTimes(1);
  });

  it('"Quitter" goes to the page before the form', async () => {
    const { result, rerender } = render();
    for (const dirty of [true, false, true]) rerender({ dirty });
    await back();
    await waitFor(() => expect(result.current.asking).toBe(true));
    const go = vi.spyOn(window.history, 'go').mockImplementation(() => {});
    act(() => result.current.leave());
    expect(go).toHaveBeenCalledWith(-2);
  });

  it('Back on an emptied form leaves at once; typing again is protected again', async () => {
    const { result, rerender } = render();
    rerender({ dirty: true });
    rerender({ dirty: false });
    const leave = vi.spyOn(window.history, 'back').mockImplementation(() => {});
    await back();
    expect(leave).toHaveBeenCalledTimes(1);
    expect(result.current.asking).toBe(false);
    const push = vi.spyOn(window.history, 'pushState');
    rerender({ dirty: true });
    expect(push).toHaveBeenCalledTimes(1);
  });
});
