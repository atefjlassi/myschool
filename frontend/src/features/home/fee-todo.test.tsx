import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../../test/intl';
import { FeeTodoCards } from './FeeTodoCards';

vi.mock('@/i18n/navigation', () => ({
  Link: (props: React.ComponentProps<'a'>) => <a {...props} />,
}));

const draft = {
  establishmentId: 'e1',
  academicYearId: 'y1',
  year: '2026-2027',
  establishment: 'Collège',
  students: 184,
};

describe('home cards of the fees (F-104 AC-30)', () => {
  it('opens the plan to activate and the fees to verify', () => {
    renderWithIntl(<FeeTodoCards todo={{ drafts: [draft], reviews: 3 }} showEstablishment />);
    const plan = screen.getByTestId('home-fee-plan');
    expect(plan).toHaveTextContent('Collège · 184 élèves n’ont pas encore d’échéances.');
    expect(screen.getByRole('link', { name: 'Ouvrir les tarifs' })).toHaveAttribute(
      'href',
      '/fee-plan?establishment=e1&year=y1',
    );
    expect(screen.getByTestId('home-fee-reviews-count')).toHaveTextContent('3');
    expect(screen.getByRole('link', { name: 'Voir' })).toHaveAttribute('href', '/fee-reviews');
  });

  it('shows nothing when nothing waits; Arabic plural of two', () => {
    const { unmount } = renderWithIntl(
      <FeeTodoCards todo={{ drafts: [], reviews: 0 }} showEstablishment={false} />,
    );
    expect(screen.getByTestId('root')).toBeEmptyDOMElement();
    unmount();
    renderWithIntl(
      <FeeTodoCards
        todo={{ drafts: [{ ...draft, students: 2 }], reviews: 0 }}
        showEstablishment={false}
      />,
      'ar',
    );
    expect(screen.getByTestId('home-fee-plan')).toHaveTextContent('تلميذان دون أقساط بعد.');
  });
});
