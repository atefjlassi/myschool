import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Facts } from './Facts';
import { Figures } from './Figures';
import { Fold } from './Fold';
import { FormSection, FormSheet } from './FormSheet';
import { OtherName, RecordHeader } from './RecordHeader';

describe('RecordHeader', () => {
  it('shows the title, the other name, the facts and the actions', () => {
    render(
      <RecordHeader
        breadcrumb="Élèves"
        title={<h1>Yassine Ben Salah</h1>}
        other={<OtherName testId="other">ياسين بن صالح</OtherName>}
        facts={<Facts testId="facts" facts={[{ key: 'age', label: 'Âge', value: '10 ans' }]} />}
        actions={<button>Modifier</button>}
      />,
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Yassine Ben Salah');
    expect(screen.getByTestId('other')).toHaveTextContent('ياسين بن صالح');
    expect(screen.getByTestId('facts')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Modifier' })).toBeInTheDocument();
  });

  it('leaves no empty block when every action is hidden', () => {
    const { container } = render(
      <RecordHeader breadcrumb="Élèves" title={<h1>Yassine</h1>} actions={[false, null]} />,
    );
    expect(container.querySelector('header')!.children).toHaveLength(2);
  });
});

describe('Facts', () => {
  it('a plain fact keeps its label for screen readers', () => {
    render(
      <Facts
        facts={[
          { key: 'age', label: 'Âge', value: '10 ans', plain: true },
          { key: 'matricule', label: 'Matricule', value: '00001' },
        ]}
      />,
    );
    expect(screen.getByText('Âge')).toHaveClass('sr-only');
    expect(screen.getByText('Matricule')).not.toHaveClass('sr-only');
    expect(screen.getByTestId('fact-age')).toHaveTextContent('10 ans');
  });
});

describe('Figures', () => {
  it('a number to act on stands out only when it is not zero', () => {
    render(
      <Figures
        figures={[
          { key: 'check', label: 'À vérifier', value: 2, attention: true, testId: 'check' },
          { key: 'phone', label: 'Sans téléphone', value: 0, attention: true, testId: 'phone' },
        ]}
      />,
    );
    expect(screen.getByTestId('check')).toHaveClass('text-warning');
    expect(screen.getByTestId('phone')).not.toHaveClass('text-warning');
  });
});

describe('FormSheet', () => {
  it('each part is a group named by its title', () => {
    render(
      <FormSheet footer={<button>Enregistrer</button>}>
        <FormSection title="Contact" description="Pour les reçus">
          <input aria-label="Téléphone" />
        </FormSection>
      </FormSheet>,
    );
    const part = screen.getByRole('group', { name: 'Contact' });
    expect(part).toHaveTextContent('Pour les reçus');
    expect(within(part).getByLabelText('Téléphone')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeInTheDocument();
  });
});

describe('Fold', () => {
  it('opens and closes under its title', async () => {
    render(
      <Fold title="Autres niveaux">
        <p>Préscolaire</p>
      </Fold>,
    );
    const title = screen.getByRole('button', { name: 'Autres niveaux' });
    expect(title).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(title);
    expect(title).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Préscolaire')).toBeVisible();
  });
});
