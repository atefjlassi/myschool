import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithIntl } from '../../../test/intl';
import { OrganizationFilters } from './OrganizationFilters';
import { OrganizationTable } from './OrganizationTable';
import type { OrganizationListItem } from './types';

const ORGS: OrganizationListItem[] = [
  {
    id: '0193b1c2-7a00-7000-8000-00000000000a',
    slug: 'les-oliviers',
    legalNameFr: 'École Les Oliviers',
    legalNameAr: 'مدرسة الزياتين',
    status: 'ACTIVE',
    planMaxStudents: 300,
    planExpiresOn: '2027-09-30',
    activeStudents: 0,
    createdAt: '2026-12-01T09:00:00Z',
  },
  {
    id: '0193b1c2-7a00-7000-8000-00000000000c',
    slug: 'ennour',
    legalNameFr: 'École Ennour',
    legalNameAr: null,
    status: 'SUSPENDED',
    planMaxStudents: 120,
    planExpiresOn: '2027-01-15',
    activeStudents: 42,
    createdAt: '2026-12-10T09:00:00Z',
  },
];

describe('OrganizationTable (AC-10)', () => {
  it('shows name, status, active/max students, expiry and creation date, with detail links', () => {
    renderWithIntl(
      <OrganizationTable organizations={ORGS} basePath="/fr/platform/organizations" />,
    );
    const row = screen.getByTestId('organization-row-ennour');
    expect(within(row).getByRole('link', { name: 'École Ennour' })).toHaveAttribute(
      'href',
      '/fr/platform/organizations/0193b1c2-7a00-7000-8000-00000000000c',
    );
    expect(row).toHaveTextContent('Suspendue');
    expect(row).toHaveTextContent('42 / 120');
    expect(row).toHaveTextContent('15 janvier 2027');
    expect(row).toHaveTextContent('10/12/2026');
    expect(screen.getByTestId('organization-row-les-oliviers')).toHaveTextContent('مدرسة الزياتين');
  });

  it('empty state', () => {
    renderWithIntl(<OrganizationTable organizations={[]} basePath="/x" />);
    expect(screen.getByTestId('organizations-empty')).toBeInTheDocument();
  });
});

describe('OrganizationFilters (AC-10)', () => {
  it('is a GET form pre-filled from the URL query (status checkboxes, q, sort)', () => {
    renderWithIntl(
      <OrganizationFilters
        basePath="/fr/platform/organizations"
        query={{ status: ['SUSPENDED'], q: 'enn', page: 0, size: 20, sort: 'planExpiresOn,asc' }}
      />,
    );
    const form = screen.getByTestId('organization-filters');
    expect(form).toHaveAttribute('method', 'get');
    expect(form).toHaveAttribute('action', '/fr/platform/organizations');
    expect(screen.getByRole('searchbox', { name: 'Rechercher' })).toHaveValue('enn');
    expect(screen.getByTestId('filter-status-SUSPENDED')).toBeChecked();
    expect(screen.getByTestId('filter-status-TRIAL')).not.toBeChecked();
    expect(screen.getByRole('combobox', { name: 'Tri' })).toBeVisible();
    // What the browser sends.
    const sent = new FormData(form as HTMLFormElement);
    expect(sent.getAll('status')).toEqual(['SUSPENDED']);
    expect(sent.get('sort')).toBe('planExpiresOn,asc');
  });
});
