import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../../test/intl';
import { InvitationList } from './InvitationList';
import { InviteOwnerForm } from './InviteOwnerForm';
import { OrganizationForm } from './OrganizationForm';
import type { InvitationSummary } from './types';

const ORG = '0193b1c2-7a00-7000-8000-00000000000c';

describe('OrganizationForm (AC-1)', () => {
  it('shows field errors next to inputs and the API code on top, keeping typed values', async () => {
    const action = vi.fn().mockResolvedValue({
      values: { legalNameFr: 'École X', phone: '12' },
      fieldErrors: { phone: 'validation.format' },
      code: 'organization.slugTaken',
    });
    const user = userEvent.setup();
    renderWithIntl(<OrganizationForm action={action} mode="create" cancelHref="/x" />);
    await user.click(screen.getByTestId('organization-submit'));
    expect(await screen.findByTestId('phone-error')).toHaveTextContent('Format invalide.');
    expect(screen.getByRole('textbox', { name: /Téléphone/ })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(await screen.findByTestId('organization-form-error')).toHaveTextContent(
      'Ce slug est déjà utilisé',
    );
    expect(screen.getByRole('textbox', { name: /Raison sociale \(français\)/ })).toHaveValue(
      'École X',
    );
  });

  it('edit mode: AR inputs are RTL, slug only while TRIAL, version + initial values sent', () => {
    const { container } = renderWithIntl(
      <OrganizationForm
        action={vi.fn()}
        mode="edit"
        version={7}
        slugEditable
        defaults={{ legalNameFr: 'École X', slug: 'ecole-x' }}
        cancelHref="/x"
      />,
    );
    expect(screen.getByRole('textbox', { name: /Raison sociale \(arabe\)/ })).toHaveAttribute(
      'dir',
      'rtl',
    );
    expect(screen.getByRole('textbox', { name: 'Slug' })).toHaveValue('ecole-x');
    expect(container.querySelector('input[name="version"]')).toHaveValue('7');
    expect(
      JSON.parse((container.querySelector('input[name="initial"]') as HTMLInputElement).value),
    ).toEqual({
      legalNameFr: 'École X',
      slug: 'ecole-x',
    });
  });
});

describe('InviteOwnerForm (AC-2)', () => {
  it('on success hands the one-time link to the dialog', async () => {
    const issued = {
      invitationUrl: 'http://x/fr/invitations/t',
      emailDelivery: 'SENT',
      email: 'o@x.tn',
    };
    const action = vi.fn().mockResolvedValue({ issued, nonce: 1 });
    const onIssued = vi.fn();
    const user = userEvent.setup();
    renderWithIntl(<InviteOwnerForm action={action} onIssued={onIssued} />);
    await user.type(screen.getByRole('textbox', { name: 'Email du promoteur' }), 'o@x.tn');
    await user.click(screen.getByTestId('invite-submit'));
    await waitFor(() => expect(onIssued).toHaveBeenCalledWith(issued));
    const formData = action.mock.calls[0][1] as FormData;
    expect(formData.get('email')).toBe('o@x.tn');
    expect(formData.get('language')).toBe('fr');
  });

  it('shows alreadyPending; disabled when the organization is not TRIAL/ACTIVE', async () => {
    const user = userEvent.setup();
    const { unmount } = renderWithIntl(
      <InviteOwnerForm
        action={vi.fn().mockResolvedValue({ code: 'invitation.alreadyPending' })}
        onIssued={vi.fn()}
      />,
    );
    await user.click(screen.getByTestId('invite-submit'));
    expect(await screen.findByTestId('invite-error')).toHaveTextContent('Renvoyer');
    unmount();
    renderWithIntl(<InviteOwnerForm action={vi.fn()} onIssued={vi.fn()} disabled />);
    expect(screen.getByTestId('invite-submit')).toBeDisabled();
  });

  it('accountInOtherOrganization (F-006 AC-8) → message under the email field, no top error', async () => {
    const action = vi.fn().mockResolvedValue({
      values: { email: 'teacher.a@myschool.local', language: 'fr' },
      fieldErrors: { email: 'invitation.accountInOtherOrganization' },
    });
    const onIssued = vi.fn();
    const user = userEvent.setup();
    renderWithIntl(<InviteOwnerForm action={action} onIssued={onIssued} />);
    await user.click(screen.getByTestId('invite-submit'));
    expect(await screen.findByTestId('email-error')).toHaveTextContent(
      "Cette adresse appartient déjà à un compte d'une autre organisation. Utilisez une autre adresse.",
    );
    const email = screen.getByRole('textbox', { name: 'Email du promoteur' });
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(email).toHaveValue('teacher.a@myschool.local');
    expect(screen.queryByTestId('invite-error')).not.toBeInTheDocument();
    expect(onIssued).not.toHaveBeenCalled();
  });

  it('identity.providerUnavailable (503, Keycloak down) → message on top', async () => {
    const user = userEvent.setup();
    renderWithIntl(
      <InviteOwnerForm
        action={vi.fn().mockResolvedValue({ code: 'identity.providerUnavailable' })}
        onIssued={vi.fn()}
      />,
    );
    await user.click(screen.getByTestId('invite-submit'));
    expect(await screen.findByTestId('invite-error')).toHaveTextContent(
      "Le service d'identité est indisponible.",
    );
  });
});

describe('InvitationList (AC-6)', () => {
  const base: InvitationSummary = {
    id: '0193b1c2-7a00-7000-8000-0000000000f1',
    organizationId: ORG,
    email: 'owner@x.tn',
    role: 'OWNER',
    language: 'ar',
    status: 'PENDING',
    expiresAt: '2026-12-22T10:00:00Z',
    sentCount: 1,
    lastSentAt: '2026-12-15T10:00:00Z',
    createdAt: '2026-12-15T10:00:00Z',
  };

  it('resend/revoke only for pending (incl. expired); resend opens the new link', async () => {
    const issued = { invitationUrl: 'http://x/new', emailDelivery: 'SENT', email: 'owner@x.tn' };
    const resend = vi.fn().mockResolvedValue({ ok: true, issued });
    const revoke = vi.fn().mockResolvedValue({ ok: true });
    const onIssued = vi.fn();
    const user = userEvent.setup();
    renderWithIntl(
      <InvitationList
        organizationId={ORG}
        invitations={[
          base,
          { ...base, id: '0193b1c2-7a00-7000-8000-0000000000f2', status: 'ACCEPTED' },
          { ...base, id: '0193b1c2-7a00-7000-8000-0000000000f3', status: 'EXPIRED' },
        ]}
        resend={resend}
        revoke={revoke}
        onIssued={onIssued}
      />,
    );
    expect(screen.getAllByTestId('invitation-resend')).toHaveLength(2);
    expect(screen.getByTestId(`invitation-${base.id}`)).toHaveTextContent('Arabe');

    await user.click(screen.getAllByTestId('invitation-resend')[0]);
    await waitFor(() => expect(onIssued).toHaveBeenCalledWith(issued));
    expect(resend).toHaveBeenCalledWith({ organizationId: ORG, invitationId: base.id });

    await user.click(screen.getAllByTestId('invitation-revoke')[0]);
    await user.click(await screen.findByTestId('revoke-confirm-button'));
    await waitFor(() =>
      expect(revoke).toHaveBeenCalledWith({ organizationId: ORG, invitationId: base.id }),
    );
  });

  it.each([
    [
      'invitation.accountInOtherOrganization',
      "Cette adresse appartient déjà à un compte d'une autre organisation. Utilisez une autre adresse.",
    ],
    [
      'invitation.alreadyMember',
      "Cette adresse appartient déjà à un membre de cette organisation. Aucune invitation n'a été envoyée.",
    ],
    ['identity.providerUnavailable', "Le service d'identité est indisponible."],
  ])('resend %s (F-006 AC-8, F-004 AC-22) → console message, no link', async (code, text) => {
    const onIssued = vi.fn();
    const user = userEvent.setup();
    renderWithIntl(
      <InvitationList
        organizationId={ORG}
        invitations={[base]}
        resend={vi.fn().mockResolvedValue({ ok: false, code })}
        revoke={vi.fn()}
        onIssued={onIssued}
      />,
    );
    await user.click(screen.getByTestId('invitation-resend'));
    expect(await screen.findByTestId('invitation-error')).toHaveTextContent(text);
    expect(onIssued).not.toHaveBeenCalled();
  });

  it('409 notPending → translated message', async () => {
    const user = userEvent.setup();
    renderWithIntl(
      <InvitationList
        organizationId={ORG}
        invitations={[base]}
        resend={vi.fn().mockResolvedValue({ ok: false, code: 'invitation.notPending' })}
        revoke={vi.fn()}
        onIssued={vi.fn()}
      />,
    );
    await user.click(screen.getByTestId('invitation-resend'));
    expect(await screen.findByTestId('invitation-error')).toHaveTextContent(
      "Cette invitation n'est plus en attente.",
    );
  });
});
