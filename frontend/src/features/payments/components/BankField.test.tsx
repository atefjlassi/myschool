import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it } from 'vitest';
import { BankField } from './BankField';

function Field({ error }: { error?: string }) {
  const [value, setValue] = useState('');
  return (
    <BankField
      id="bank"
      label="Banque"
      value={value}
      onValueChange={setValue}
      banks={['BIAT', 'STB', 'Amen Bank']}
      error={error}
    />
  );
}

it('proposes the banks that match, and accepts another name', async () => {
  render(<Field />);
  const user = userEvent.setup({ pointerEventsCheck: 0 });
  const field = screen.getByRole('combobox', { name: 'Banque' });
  await user.type(field, 'st');
  await user.click(await screen.findByRole('option', { name: 'STB' }));
  expect(field).toHaveValue('STB');
  await user.clear(field);
  await user.type(field, 'Banque de l’étranger');
  await user.tab();
  expect(field).toHaveValue('Banque de l’étranger');
});

it('ties its error to the field', () => {
  render(<Field error="Obligatoire" />);
  expect(screen.getByRole('combobox')).toHaveAccessibleDescription('Obligatoire');
});
