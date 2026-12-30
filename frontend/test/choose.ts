import { waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

export const openChoices = () =>
  waitFor(() => {
    const options = [...document.querySelectorAll<HTMLElement>('[role="option"]')];
    if (options.length === 0) throw new Error('No list is open');
    return options;
  });

/** Opens a list and picks the choice with this value. */
export async function choose(list: HTMLElement, value: string) {
  // jsdom never places the popup, which takes no pointer until then.
  const user = userEvent.setup({ pointerEventsCheck: 0 });
  await user.click(list);
  await waitFor(() => {
    if (!document.activeElement?.closest('[role="listbox"]')) throw new Error('Still opening');
  });
  const option = (await openChoices()).find((o) => o.dataset.value === value);
  if (!option) throw new Error(`No choice "${value}" in the list`);
  await user.click(option);
  await waitFor(() => {
    if (list.getAttribute('aria-expanded') === 'true') throw new Error('The list is still open');
  });
}
