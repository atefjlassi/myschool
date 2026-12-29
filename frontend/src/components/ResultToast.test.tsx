import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../test/intl';
import { ResultToast } from './ResultToast';
import { Dialog, DialogContent, DialogTitle } from './ui/dialog';

const text = 'Le service d’identité est indisponible.';

/** Each click is a new failure with the same words. */
function Failing() {
  const [failure, setFailure] = useState<object | null>(null);
  return (
    <>
      <button onClick={() => setFailure({})}>try</button>
      <button onClick={() => setFailure(null)}>done</button>
      {failure && <ResultToast tone="destructive" text={text} trigger={failure} testId="failed" />}
    </>
  );
}

describe('ResultToast (IMP-006)', () => {
  it('an error is announced, stays until closed, and shows again when it happens again', async () => {
    const user = userEvent.setup();
    renderWithIntl(<Failing />, 'ar');
    await user.click(screen.getByText('try'));
    const toast = await screen.findByTestId('failed');
    expect(toast).toHaveRole('alert');
    expect(toast).toHaveTextContent(text);
    await user.click(screen.getByRole('button', { name: 'إغلاق الرسالة' }));
    await waitFor(() => expect(screen.queryByTestId('failed')).toBeNull());
    await user.click(screen.getByText('try'));
    expect(await screen.findByTestId('failed')).toBeInTheDocument();
  });

  it('an error goes away when the next attempt works', async () => {
    const user = userEvent.setup();
    renderWithIntl(<Failing />);
    await user.click(screen.getByText('try'));
    await screen.findByTestId('failed');
    await user.click(screen.getByText('done'));
    await waitFor(() => expect(screen.queryByTestId('failed')).toBeNull());
  });

  it('a success closes by itself', async () => {
    renderWithIntl(<ResultToast tone="success" text="Enregistré." testId="saved" />);
    expect(await screen.findByTestId('saved')).toHaveRole('status');
    await waitFor(() => expect(screen.queryByTestId('saved')).toBeNull(), { timeout: 6_000 });
  });

  it('closing a toast above a window keeps the window open', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    renderWithIntl(
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent closeLabel="x">
          <DialogTitle>Window</DialogTitle>
          <ResultToast tone="destructive" text={text} testId="failed" />
        </DialogContent>
      </Dialog>,
    );
    await screen.findByTestId('failed');
    const region = document.querySelector<HTMLElement>('[data-sonner-toaster]')!;
    await user.click(within(region).getByTestId('toast-close'));
    await waitFor(() => expect(screen.queryByTestId('failed')).toBeNull());
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});
