import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RadioGroup, RadioGroupItem } from './radio-group';

function setup(disabled = false) {
  const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
  render(
    <form onSubmit={onSubmit}>
      <RadioGroup name="reason" defaultValue="left">
        <RadioGroupItem value="left" aria-label="left" />
        <RadioGroupItem value="other" aria-label="other" />
      </RadioGroup>
      <button type="button">cancel</button>
      <button type="submit" disabled={disabled}>
        save
      </button>
    </form>,
  );
  return onSubmit;
}

describe('RadioGroupItem', () => {
  it('Enter submits the form once, as with a native radio', () => {
    const onSubmit = setup();
    fireEvent.keyDown(screen.getByRole('radio', { name: 'left' }), { key: 'Enter' });
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('Enter does nothing while the submit button is disabled', () => {
    const onSubmit = setup(true);
    fireEvent.keyDown(screen.getByRole('radio', { name: 'left' }), { key: 'Enter' });
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
