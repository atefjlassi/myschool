import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ORG_A, ORG_B } from '../../../test/auth-fixtures';
import { renderWithIntl } from '../../../test/intl';
import { ORG_A_SUMMARY, ORG_B_SUMMARY } from '../../../test/me-fixtures';
import { TenantSwitcher } from './TenantSwitcher';

const switchTenant = vi.hoisted(() => vi.fn());
vi.mock('./actions', () => ({ switchTenant, setPreferredLocale: vi.fn() }));

describe('TenantSwitcher (AC-21, AC-23)', () => {
  beforeEach(() => switchTenant.mockReset());

  it('is hidden with fewer than 2 organizations', () => {
    renderWithIntl(<TenantSwitcher organizations={[ORG_A_SUMMARY]} activeTenantId={ORG_A} />);
    expect(screen.queryByTestId('tenant-switcher')).not.toBeInTheDocument();
    renderWithIntl(<TenantSwitcher organizations={[]} activeTenantId={null} />);
    expect(screen.queryByTestId('tenant-switcher')).not.toBeInTheDocument();
  });

  it('lists the organizations (names in the UI locale) and switches to the chosen one', async () => {
    switchTenant.mockResolvedValueOnce(undefined);
    const user = userEvent.setup();
    renderWithIntl(
      <TenantSwitcher organizations={[ORG_B_SUMMARY, ORG_A_SUMMARY]} activeTenantId={ORG_A} />,
      'ar',
    );

    await user.click(screen.getByTestId('tenant-switcher'));
    expect(await screen.findByText('مدرسة الأمل')).toBeInTheDocument();
    expect(screen.getByTestId(`tenant-option-${ORG_A}`)).toHaveAttribute('aria-current', 'true');

    await user.click(screen.getByTestId(`tenant-option-${ORG_B}`));
    await waitFor(() =>
      expect(switchTenant).toHaveBeenCalledWith({ organizationId: ORG_B, tenantId: ORG_A }),
    );
  });

  it('does nothing when the active organization is chosen again', async () => {
    const user = userEvent.setup();
    renderWithIntl(
      <TenantSwitcher organizations={[ORG_A_SUMMARY, ORG_B_SUMMARY]} activeTenantId={ORG_A} />,
    );
    await user.click(screen.getByTestId('tenant-switcher'));
    await user.click(await screen.findByTestId(`tenant-option-${ORG_A}`));
    expect(switchTenant).not.toHaveBeenCalled();
  });

  it('shows the translated error code returned by the action', async () => {
    switchTenant.mockResolvedValueOnce({ code: 'tenant.switchFailed' });
    const user = userEvent.setup();
    renderWithIntl(
      <TenantSwitcher organizations={[ORG_A_SUMMARY, ORG_B_SUMMARY]} activeTenantId={ORG_A} />,
    );

    await user.click(screen.getByTestId('tenant-switcher'));
    await user.click(await screen.findByTestId(`tenant-option-${ORG_B}`));

    expect(await screen.findByTestId('tenant-switch-error')).toHaveTextContent(
      "Le changement d'organisation a échoué. Réessayez.",
    );
  });
});
