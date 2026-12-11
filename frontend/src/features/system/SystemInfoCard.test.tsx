import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SystemInfoCard } from './SystemInfoCard';

describe('SystemInfoCard', () => {
  it('shows the backend name and version', () => {
    render(
      <SystemInfoCard
        info={{
          name: 'myschool-backend',
          version: '0.1.0-SNAPSHOT',
          buildTime: '2026-12-05T00:00:00Z',
        }}
      />,
    );

    expect(screen.getByTestId('system-name')).toHaveTextContent('myschool-backend');
    expect(screen.getByTestId('system-version')).toHaveTextContent('0.1.0-SNAPSHOT');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows an alert when the backend is unavailable', () => {
    render(<SystemInfoCard error />);

    expect(screen.getByRole('alert')).toHaveTextContent('Backend unavailable.');
    expect(screen.queryByTestId('system-version')).not.toBeInTheDocument();
  });
});
