import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../test/intl';
import { DateInput } from './DateInput';

type Props = Partial<React.ComponentProps<typeof DateInput>>;

function Controlled({ start = '', onValueChange, ...props }: Props & { start?: string }) {
  const [value, setValue] = useState(start);
  return (
    <DateInput
      aria-label="Jour"
      value={value}
      onValueChange={(v) => {
        setValue(v);
        onValueChange?.(v);
      }}
      {...props}
    />
  );
}

const field = () => screen.getByRole('textbox', { name: 'Jour' });

// Loaded when the calendar opens; on a loaded machine that takes longer than the test waits.
beforeAll(() => import('./DayCalendar').then(() => undefined), 60_000);

describe('DateInput', () => {
  it('shows the day first; typed digits get their slashes', async () => {
    const changed = vi.fn();
    renderWithIntl(<Controlled start="2026-09-15" onValueChange={changed} />);
    expect(field()).toHaveValue('15/09/2026');
    const user = userEvent.setup();
    await user.clear(field());
    await user.type(field(), '04032027');
    expect(field()).toHaveValue('04/03/2027');
    expect(changed).toHaveBeenLastCalledWith('2027-03-04');
  });

  it('a day left half typed is given as it is, so that the form refuses it', async () => {
    const changed = vi.fn();
    renderWithIntl(<Controlled onValueChange={changed} />);
    const user = userEvent.setup();
    await user.type(field(), '1403');
    expect(changed).toHaveBeenLastCalledWith('');
    await user.tab();
    expect(changed).toHaveBeenLastCalledWith('14/03/');
  });

  it('onDay: only whole days inside the bounds; a half typed one goes back', async () => {
    const onDay = vi.fn();
    renderWithIntl(
      <DateInput aria-label="Jour" value="2026-12-29" max="2026-12-29" onDay={onDay} required />,
    );
    const user = userEvent.setup();
    await user.clear(field());
    await user.type(field(), '30122026');
    expect(onDay).not.toHaveBeenCalled();
    fireEvent.blur(field());
    expect(field()).toHaveValue('29/12/2026');
    await user.clear(field());
    await user.type(field(), '28122026');
    expect(onDay).toHaveBeenCalledExactlyOnceWith('2026-12-28');
  });

  it('sends the plain date with the form', () => {
    const { container } = renderWithIntl(
      <form>
        <DateInput aria-label="Jour" name="day" defaultValue="2026-09-15" />
      </form>,
    );
    expect(new FormData(container.querySelector('form')!).get('day')).toBe('2026-09-15');
  });

  it.each(['fr', 'ar'] as const)('a day is chosen in the calendar (%s)', async (locale) => {
    const changed = vi.fn();
    renderWithIntl(<Controlled start="2026-09-15" onValueChange={changed} />, locale);
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    await user.click(screen.getByRole('button'));
    const grid = await screen.findByRole('grid');
    const day = [...grid.querySelectorAll('button')].find((b) => b.textContent === '22');
    await user.click(day!);
    expect(changed).toHaveBeenLastCalledWith('2026-09-22');
    await waitFor(() => expect(screen.queryByRole('grid')).not.toBeInTheDocument());
    expect(field()).toHaveValue('22/09/2026');
  });
});
