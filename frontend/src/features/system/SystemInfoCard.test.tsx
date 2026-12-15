import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithIntl } from '../../../test/intl';
import { SystemInfoCard } from './SystemInfoCard';

const INFO = {
  name: 'myschool-backend',
  version: '0.1.0-SNAPSHOT',
  buildTime: '2026-12-05T00:00:00Z',
};

describe('SystemInfoCard', () => {
  it('shows the backend name and version', () => {
    renderWithIntl(<SystemInfoCard info={INFO} />);

    expect(screen.getByTestId('system-name')).toHaveTextContent('myschool-backend');
    expect(screen.getByTestId('system-version')).toHaveTextContent('0.1.0-SNAPSHOT');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows a translated alert when the backend is unavailable (fr, ar)', () => {
    const { unmount } = renderWithIntl(<SystemInfoCard error />);
    expect(screen.getByRole('alert')).toHaveTextContent('Serveur indisponible.');
    unmount();

    renderWithIntl(<SystemInfoCard error />, 'ar');
    expect(screen.getByRole('alert')).toHaveTextContent('الخادم غير متاح.');
    expect(screen.queryByTestId('system-version')).not.toBeInTheDocument();
  });
});
