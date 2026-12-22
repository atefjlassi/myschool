import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithIntl } from '../../../test/intl';
import { meFixture, ORG_B_SUMMARY } from '../../../test/me-fixtures';
import { HomeContent } from './HomeContent';

describe('HomeContent (AC-22)', () => {
  it('fr: welcome, organization and translated roles', () => {
    renderWithIntl(
      <HomeContent me={meFixture({ roles: ['OWNER', 'TEACHER'] })} tenantChanged={false} />,
    );
    expect(screen.getByTestId('home-welcome')).toHaveTextContent('Bonjour Sami Trabelsi');
    expect(screen.getByTestId('home-organization')).toHaveTextContent('École Les Oliviers');
    expect(screen.getByTestId('home-roles')).toHaveTextContent('Promoteur');
    expect(screen.getByTestId('home-roles')).toHaveTextContent('Enseignant');
    expect(screen.queryByTestId('tenant-changed-notice')).not.toBeInTheDocument();
  });

  it('ar: مرحبا, Arabic organization name and roles', () => {
    renderWithIntl(
      <HomeContent
        me={meFixture({ activeTenant: ORG_B_SUMMARY, roles: ['SECRETARY'] })}
        tenantChanged={false}
      />,
      'ar',
    );
    expect(screen.getByTestId('home-welcome')).toHaveTextContent('مرحبا Sami Trabelsi');
    expect(screen.getByTestId('home-organization')).toHaveTextContent('مدرسة الأمل');
    expect(screen.getByTestId('home-roles')).toHaveTextContent('الكاتب');
  });

  it('shows the tenant-changed notice (§6) with the new organization', () => {
    renderWithIntl(<HomeContent me={meFixture()} tenantChanged />);
    expect(screen.getByRole('status')).toHaveTextContent('École Les Oliviers');
  });

  it('staff: the dashboard replaces the welcome card, the notice stays', () => {
    renderWithIntl(<HomeContent me={meFixture()} tenantChanged dashboard={<p>dashboard</p>} />);
    expect(screen.getByText('dashboard')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('École Les Oliviers');
    expect(screen.queryByTestId('home-roles')).not.toBeInTheDocument();
  });

  it('explains when there is no active organization', () => {
    renderWithIntl(
      <HomeContent me={meFixture({ activeTenant: null, roles: [] })} tenantChanged />,
      'ar',
    );
    expect(screen.getByTestId('home-no-tenant')).toHaveTextContent('لا توجد مؤسسة نشطة');
    expect(screen.queryByTestId('tenant-changed-notice')).not.toBeInTheDocument();
  });
});
