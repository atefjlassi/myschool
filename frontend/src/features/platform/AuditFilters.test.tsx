import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithIntl } from '../../../test/intl';
import { AuditFilters } from './AuditFilters';
import { AuditTable } from './AuditTable';
import type { AuditEvent } from './types';

const ORG = '0193b1c2-7a00-7000-8000-00000000000a';

describe('AuditFilters (AC-21)', () => {
  it('GET form with organization, action and date range pre-filled', () => {
    renderWithIntl(
      <AuditFilters
        basePath="/fr/platform/audit"
        organizations={[{ id: ORG, legalNameFr: 'École Les Oliviers' }]}
        filters={{
          organizationId: ORG,
          action: 'invitation.sent',
          fromDate: '2026-12-01',
          toDate: '2026-12-15',
          page: 0,
        }}
      />,
    );
    expect(screen.getByTestId('audit-filters')).toHaveAttribute('method', 'get');
    expect(screen.getByTestId('audit-filter-organization')).toHaveTextContent('École Les Oliviers');
    expect(screen.getByTestId('audit-filter-action')).toHaveTextContent('Invitation envoyée');
    expect(screen.getByTestId('audit-filter-from')).toHaveValue('01/12/2026');
    expect(screen.getByTestId('audit-filter-to')).toHaveValue('15/12/2026');
    // What the browser sends.
    const sent = new FormData(screen.getByTestId<HTMLFormElement>('audit-filters'));
    expect(Object.fromEntries(sent)).toEqual({
      organizationId: ORG,
      action: 'invitation.sent',
      from: '2026-12-01',
      to: '2026-12-15',
    });
  });
});

describe('AuditTable (AC-21)', () => {
  it('lists events with translated action/outcome and ids only', () => {
    const events: AuditEvent[] = [
      {
        id: 'e1',
        occurredAt: '2026-12-15T10:00:00Z',
        actorType: 'USER',
        actorUserId: '0193b1c2-7a00-7000-8000-000000000101',
        platformScope: true,
        organizationId: ORG,
        organizationName: 'École Les Oliviers',
        action: 'organization.statusChanged',
        targetType: 'ORGANIZATION',
        targetId: ORG,
        outcome: 'error',
        reason: 'ACTIVE->ARCHIVED',
        errorCode: 'organization.invalidTransition',
        requestId: 'req-12345678',
      },
      {
        id: 'e2',
        occurredAt: '2026-12-15T09:00:00Z',
        actorType: 'ANONYMOUS',
        platformScope: false,
        action: 'some.futureAction',
        outcome: 'ok',
      },
    ];
    renderWithIntl(<AuditTable events={events} />);
    const [first, second] = screen.getAllByTestId('audit-row');
    expect(first).toHaveTextContent('Statut modifié');
    expect(first).toHaveTextContent('Erreur');
    expect(first).toHaveTextContent('organization.invalidTransition');
    expect(first).toHaveTextContent('req-12345678');
    expect(first).toHaveTextContent('15/12/2026 11:00');
    expect(second).toHaveTextContent('some.futureAction');
    expect(second).toHaveTextContent('Anonyme');
  });

  it('empty state', () => {
    renderWithIntl(<AuditTable events={[]} />);
    expect(screen.getByTestId('audit-empty')).toBeInTheDocument();
  });
});
