import { fireEvent, screen } from '@testing-library/react';
import { useState } from 'react';
import { expect, it } from 'vitest';
import { renderWithIntl } from '../../../test/intl';
import { SchoolYearCard } from './components/SchoolYearCard';
import type { Installment } from './types';

const month = (key: string, over: Partial<Installment> = {}): Installment => ({
  id: key,
  version: 0,
  feeId: 'tui',
  feeNameFr: 'Scolarité',
  feeNameAr: 'معلوم الدراسة',
  kind: 'TUITION',
  periodKey: key,
  startDate: `${key}-01`,
  dueDate: `${key}-05`,
  alreadyDue: false,
  listAmount: '280.000',
  amount: '280.000',
  paid: '0.000',
  covered: '0.000',
  left: '280.000',
  coveredBy: [],
  label: 'LATE',
  corrections: [],
  allowedActions: ['CORRECT'],
  ...over,
});
const LATE = [month('2026-10'), month('2026-11'), month('2026-12')];
const SETTLED = [
  month('2026-10', { amount: '0.000', left: '0.000', label: null }),
  month('2026-11'),
  month('2026-12'),
];

function Page() {
  const [items, setItems] = useState(LATE);
  return (
    <>
      <button onClick={() => setItems(SETTLED)}>refresh</button>
      <SchoolYearCard
        summary={null}
        installments={items}
        student="Yassine Ben Salah"
        year="2026-2027"
        total="840.000"
        today="2026-12-23"
        canCorrect
        typeName={(type) => type}
        disabled={false}
        onCorrect={() => {}}
      />
    </>
  );
}

it('keeps the month on the screen once it is corrected and no longer late', () => {
  renderWithIntl(<Page />);
  const pressed = () => screen.getByRole('button', { pressed: true });
  expect(pressed()).toBe(screen.getByTestId('strip-2026-10'));
  fireEvent.click(screen.getByText('refresh'));
  expect(pressed()).toBe(screen.getByTestId('strip-2026-10'));
  fireEvent.click(screen.getByTestId('strip-2026-12'));
  expect(pressed()).toBe(screen.getByTestId('strip-2026-12'));
});
