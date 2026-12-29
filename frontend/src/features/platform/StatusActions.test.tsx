import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../../test/intl';
import { StatusActions } from './StatusActions';

const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

const ORG = '0193b1c2-7a00-7000-8000-00000000000c';

describe('StatusActions (AC-7)', () => {
  beforeEach(() => refresh.mockReset());

  it('shows only the allowed transitions returned by the API', () => {
    renderWithIntl(
      <StatusActions
        organizationId={ORG}
        status="SUSPENDED"
        slug="ecole-ennour"
        version={3}
        allowedTransitions={['ACTIVE', 'SUSPENDED']}
        action={vi.fn()}
      />,
    );
    expect(screen.getByTestId('status-action-ACTIVE')).toHaveTextContent('Activer');
    expect(screen.getByTestId('status-action-SUSPENDED')).toHaveTextContent('Suspendre');
    expect(screen.queryByTestId('status-action-ARCHIVED')).not.toBeInTheDocument();
  });

  it('no transitions → explanation, no buttons', () => {
    renderWithIntl(
      <StatusActions
        organizationId={ORG}
        status="SUSPENDED"
        slug="x"
        version={0}
        allowedTransitions={[]}
        action={vi.fn()}
      />,
    );
    expect(screen.getByTestId('status-actions-none')).toBeInTheDocument();
  });

  it('an archived organization is reactivated, and comes back suspended (IMP-001)', async () => {
    const action = vi.fn().mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    renderWithIntl(
      <StatusActions
        organizationId={ORG}
        status="ARCHIVED"
        slug="ecole-ennour"
        version={6}
        allowedTransitions={['SUSPENDED']}
        action={action}
      />,
    );
    expect(screen.getByTestId('status-action-SUSPENDED')).toHaveTextContent('Réactiver');
    await user.click(screen.getByTestId('status-action-SUSPENDED'));
    expect(await screen.findByTestId('status-confirm')).toHaveTextContent(
      "Réactiver l'organisation ?",
    );
    await user.click(screen.getByTestId('status-confirm-button'));
    await waitFor(() =>
      expect(action).toHaveBeenCalledWith({ organizationId: ORG, status: 'SUSPENDED', version: 6 }),
    );
  });

  it('confirms, then sends status + version', async () => {
    const action = vi.fn().mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    renderWithIntl(
      <StatusActions
        organizationId={ORG}
        status="SUSPENDED"
        slug="ecole-ennour"
        version={3}
        allowedTransitions={['SUSPENDED']}
        action={action}
      />,
    );
    await user.click(screen.getByTestId('status-action-SUSPENDED'));
    expect(await screen.findByTestId('status-confirm')).toHaveTextContent(
      "Suspendre l'organisation ?",
    );
    await user.click(screen.getByTestId('status-confirm-button'));
    await waitFor(() =>
      expect(action).toHaveBeenCalledWith({ organizationId: ORG, status: 'SUSPENDED', version: 3 }),
    );
  });

  it('archiving requires typing the slug', async () => {
    const action = vi.fn().mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    renderWithIntl(
      <StatusActions
        organizationId={ORG}
        status="SUSPENDED"
        slug="ecole-ennour"
        version={5}
        allowedTransitions={['ACTIVE', 'ARCHIVED']}
        action={action}
      />,
    );
    await user.click(screen.getByTestId('status-action-ARCHIVED'));
    const confirm = await screen.findByTestId('status-confirm-button');
    expect(confirm).toBeDisabled();
    await user.type(screen.getByTestId('confirm-slug'), 'ecole-enno');
    expect(confirm).toBeDisabled();
    await user.type(screen.getByTestId('confirm-slug'), 'ur');
    expect(confirm).toBeEnabled();
    await user.click(confirm);
    await waitFor(() =>
      expect(action).toHaveBeenCalledWith(expect.objectContaining({ status: 'ARCHIVED' })),
    );
  });

  it('409 → translated code and a page refresh', async () => {
    const action = vi.fn().mockResolvedValue({ ok: false, code: 'resource.conflict' });
    const user = userEvent.setup();
    renderWithIntl(
      <StatusActions
        organizationId={ORG}
        status="SUSPENDED"
        slug="x1"
        version={1}
        allowedTransitions={['ACTIVE']}
        action={action}
      />,
    );
    await user.click(screen.getByTestId('status-action-ACTIVE'));
    await user.click(await screen.findByTestId('status-confirm-button'));
    expect(await screen.findByTestId('status-error')).toHaveTextContent(
      'Ces données ont été modifiées entre-temps',
    );
    expect(refresh).toHaveBeenCalled();
  });
});
