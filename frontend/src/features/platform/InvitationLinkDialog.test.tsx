import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../../test/intl';
import { InvitationLinkDialog } from './InvitationLinkDialog';

const URL_ = 'http://localhost:3000/fr/invitations/AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_abcde';

describe('InvitationLinkDialog (AC-2)', () => {
  it('is closed without an issued link', () => {
    renderWithIntl(<InvitationLinkDialog issued={null} onClose={vi.fn()} />);
    expect(screen.queryByTestId('invitation-link-dialog')).not.toBeInTheDocument();
  });

  it('shows the link once, copies it, warns it will not be shown again', async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    const onClose = vi.fn();
    renderWithIntl(
      <InvitationLinkDialog
        issued={{ invitationUrl: URL_, emailDelivery: 'SENT', email: 'owner@ennour.tn' }}
        onClose={onClose}
      />,
    );
    expect(screen.getByTestId('invitation-link')).toHaveValue(URL_);
    expect(screen.getByTestId('invitation-link-dialog')).toHaveTextContent('owner@ennour.tn');
    expect(screen.getByTestId('invitation-link-dialog')).toHaveTextContent(
      'Ce lien ne sera plus affiché',
    );
    expect(screen.getByTestId('invitation-email-delivery')).toHaveAttribute(
      'data-delivery',
      'SENT',
    );

    await user.click(screen.getByTestId('invitation-link-copy'));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(URL_));
    expect(screen.getByTestId('invitation-link-copy')).toHaveTextContent('Copié');

    await user.click(screen.getByTestId('invitation-link-close'));
    expect(onClose).toHaveBeenCalled();
  });

  it('email delivery FAILED → tells the admin to share the link or resend', () => {
    renderWithIntl(
      <InvitationLinkDialog
        issued={{ invitationUrl: URL_, emailDelivery: 'FAILED', email: 'o@x.tn' }}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByTestId('invitation-email-delivery')).toHaveTextContent(
      "L'envoi de l'email a échoué",
    );
  });
});
