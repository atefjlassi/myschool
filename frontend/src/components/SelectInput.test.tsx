import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { choose, openChoices } from '../../test/choose';
import { renderWithIntl } from '../../test/intl';
import { SelectInput } from './SelectInput';

const OPTIONS = [
  { value: 'cash', label: 'Espèces' },
  { value: 'cheque', label: 'Chèque' },
];

describe('SelectInput', () => {
  it('shows the label of the value and gives the value chosen', async () => {
    const changed = vi.fn();
    renderWithIntl(
      <SelectInput aria-label="Moyen" value="cash" options={OPTIONS} onValueChange={changed} />,
    );
    const list = screen.getByRole('combobox', { name: 'Moyen' });
    expect(list).toHaveTextContent('Espèces');
    await choose(list, 'cheque');
    expect(changed).toHaveBeenCalledExactlyOnceWith('cheque');
  });

  it('a placeholder is also the way back to no choice', async () => {
    const changed = vi.fn();
    renderWithIntl(
      <SelectInput
        aria-label="Moyen"
        value="cash"
        placeholder="Choisir…"
        options={OPTIONS}
        onValueChange={changed}
      />,
    );
    await choose(screen.getByRole('combobox'), '');
    expect(changed).toHaveBeenCalledExactlyOnceWith('');
  });

  it('groups have their name', async () => {
    renderWithIntl(
      <SelectInput
        aria-label="Classe"
        value=""
        options={[{ label: '5ème année', options: [{ value: 'c1', label: '5B1' }] }]}
      />,
    );
    screen.getByRole('combobox').click();
    await openChoices();
    expect(screen.getByRole('group', { name: '5ème année' })).toHaveTextContent('5B1');
  });

  it('sends its value with the form', () => {
    const { container } = renderWithIntl(
      <form>
        <SelectInput aria-label="Moyen" name="means" defaultValue="cheque" options={OPTIONS} />
      </form>,
    );
    expect(new FormData(container.querySelector('form')!).get('means')).toBe('cheque');
  });
});
