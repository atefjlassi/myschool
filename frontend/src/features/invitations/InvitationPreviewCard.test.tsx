import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../../test/intl';
import { AcceptInvitationButton } from './AcceptInvitationButton';
import { InvitationPreviewCard, type PreviewView, previewViewOf } from './InvitationPreviewCard';
import { RequestAccountButton } from './RequestAccountButton';
import { loginToAcceptHref } from './token';

const TOKEN = 'dev-only-invitation-token-el-amal-owner-b00';
const VALID: PreviewView = {
  state: 'VALID',
  preview: {
    state: 'VALID',
    role: 'OWNER',
    language: 'fr',
    organization: { legalNameFr: 'École El Amal', legalNameAr: 'مدرسة الأمل' },
    expiresAt: '2026-12-22T10:00:00Z',
  },
};

describe('InvitationPreviewCard (AC-5)', () => {
  it('fr VALID: organization, role and expiry, with the actions', () => {
    renderWithIntl(
      <InvitationPreviewCard view={VALID}>
        <button>action</button>
      </InvitationPreviewCard>,
    );
    expect(screen.getByTestId('invitation-organization')).toHaveTextContent(
      'Vous êtes invité à rejoindre École El Amal en tant que Promoteur.',
    );
    expect(screen.getByTestId('invitation-expires')).toHaveTextContent('22/12/2026 11:00');
    expect(screen.getByRole('button', { name: 'action' })).toBeInTheDocument();
  });

  it('ar VALID: Arabic organization name and role, RTL', () => {
    renderWithIntl(<InvitationPreviewCard view={VALID} />, 'ar');
    expect(screen.getByTestId('root')).toHaveAttribute('dir', 'rtl');
    expect(screen.getByTestId('invitation-organization')).toHaveTextContent(
      'أنت مدعو للانضمام إلى مدرسة الأمل بصفة الباعث.',
    );
  });

  it.each([
    ['EXPIRED', 'Invitation expirée', 'انتهت صلاحية الدعوة'],
    ['ACCEPTED', 'Invitation déjà utilisée', 'الدعوة مستعملة'],
    ['REVOKED', 'Invitation annulée', 'تم إلغاء الدعوة'],
    ['ORGANIZATION_UNAVAILABLE', 'Organisation indisponible', 'المؤسسة غير متاحة'],
    ['NOT_FOUND', "Lien d'invitation invalide", 'رابط دعوة غير صالح'],
    ['RATE_LIMITED', 'Trop de tentatives', 'محاولات كثيرة'],
  ] as const)('%s: clear message in fr and ar, no actions, no organization', (state, fr, ar) => {
    const { unmount } = renderWithIntl(
      <InvitationPreviewCard view={{ state }}>
        <button>action</button>
      </InvitationPreviewCard>,
    );
    expect(screen.getByTestId('invitation-preview')).toHaveAttribute('data-state', state);
    expect(screen.getByRole('heading')).toHaveTextContent(fr);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    unmount();
    renderWithIntl(<InvitationPreviewCard view={{ state }} />, 'ar');
    expect(screen.getByRole('heading')).toHaveTextContent(ar);
  });

  it('previewViewOf maps API results (VALID without organization is treated as an error)', () => {
    expect(previewViewOf({ kind: 'notFound' })).toEqual({ state: 'NOT_FOUND' });
    expect(
      previewViewOf({
        kind: 'preview',
        preview: { state: 'EXPIRED', role: 'OWNER', language: 'ar' },
      }),
    ).toEqual({ state: 'EXPIRED', fromSchool: false });
    expect(
      previewViewOf({
        kind: 'preview',
        preview: { state: 'VALID', role: 'OWNER', language: 'fr' },
      }),
    ).toEqual({ state: 'ERROR', fromSchool: false });
  });

  it.each([
    ['EXPIRED', 'Demandez à votre école', 'اطلب من مدرستك'],
    ['REVOKED', 'Contactez votre école', 'اتصل بمدرستك'],
    ['ORGANIZATION_UNAVAILABLE', 'Contactez votre école', 'اتصل بمدرستك'],
  ] as const)('%s of a staff invitation: the school helps (F-107 AC-18)', (state, fr, ar) => {
    const view = previewViewOf({
      kind: 'preview',
      preview: { state, role: 'SECRETARY', language: 'fr' },
    });
    const { unmount } = renderWithIntl(<InvitationPreviewCard view={view} />);
    expect(screen.getByTestId('invitation-state-message')).toHaveTextContent(fr);
    expect(screen.getByTestId('invitation-state-message')).not.toHaveTextContent('MySchool');
    unmount();
    renderWithIntl(<InvitationPreviewCard view={view} />, 'ar');
    expect(screen.getByTestId('invitation-state-message')).toHaveTextContent(ar);
  });

  it('login link returns to the accept page (AC-4)', () => {
    expect(loginToAcceptHref('ar', TOKEN)).toBe(
      `/auth/login?returnTo=%2Far%2Finvitations%2F${TOKEN}%2Faccept`,
    );
  });
});

describe('RequestAccountButton (AC-3)', () => {
  it('202 → "check your mailbox"', async () => {
    const action = vi.fn().mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    renderWithIntl(<RequestAccountButton token={TOKEN} action={action} />);
    await user.click(screen.getByTestId('request-account'));
    expect(await screen.findByTestId('account-requested')).toHaveTextContent(
      'consultez votre boîte mail',
    );
    expect(action).toHaveBeenCalledWith(TOKEN);
  });

  it('429 with Retry-After → wait time in minutes (ar)', async () => {
    const action = vi
      .fn()
      .mockResolvedValue({ ok: false, code: 'request.rateLimited', retryAfterSeconds: 240 });
    const user = userEvent.setup();
    renderWithIntl(<RequestAccountButton token={TOKEN} action={action} />, 'ar');
    await user.click(screen.getByTestId('request-account'));
    expect(await screen.findByTestId('account-error')).toHaveTextContent('بعد 4 دقيقة');
  });

  it.each([
    ['invitation.expired', 'Cette invitation a expiré'],
    ['identity.providerUnavailable', "Le service d'identité est indisponible"],
  ])('%s → translated message', async (code, text) => {
    const user = userEvent.setup();
    renderWithIntl(
      <RequestAccountButton
        token={TOKEN}
        action={vi.fn().mockResolvedValue({ ok: false, code })}
      />,
    );
    await user.click(screen.getByTestId('request-account'));
    expect(await screen.findByTestId('account-error')).toHaveTextContent(text);
  });
});

describe('AcceptInvitationButton (AC-3, AC-4)', () => {
  it('emailMismatch → translated message and a logout form instead of the button', async () => {
    const user = userEvent.setup();
    const { container } = renderWithIntl(
      <AcceptInvitationButton
        token={TOKEN}
        action={vi.fn().mockResolvedValue({ code: 'invitation.emailMismatch' })}
      />,
      'ar',
    );
    await user.click(screen.getByTestId('accept-invitation'));
    expect(await screen.findByTestId('accept-error')).toHaveTextContent(
      'سجّل الدخول بالحساب المدعو',
    );
    expect(container.querySelector('form[action="/auth/logout"]')).toHaveAttribute(
      'method',
      'post',
    );
    expect(screen.queryByTestId('accept-invitation')).not.toBeInTheDocument();
  });

  it.each([
    [
      'fr',
      'Ce compte appartient déjà à une autre organisation. Demandez une invitation avec une autre adresse e-mail.',
      'Me connecter avec un autre compte',
    ],
    [
      'ar',
      'هذا الحساب مرتبط بمؤسسة أخرى. اطلب دعوة بعنوان بريد إلكتروني آخر.',
      'تسجيل الدخول بحساب آخر',
    ],
  ] as const)(
    '%s accountInOtherOrganization (F-006 AC-7) → message and a logout form',
    async (locale, message, logout) => {
      const user = userEvent.setup();
      const { container } = renderWithIntl(
        <AcceptInvitationButton
          token={TOKEN}
          action={vi.fn().mockResolvedValue({ code: 'invitation.accountInOtherOrganization' })}
        />,
        locale,
      );
      await user.click(screen.getByTestId('accept-invitation'));
      expect(await screen.findByTestId('accept-error')).toHaveTextContent(message);
      expect(screen.getByTestId('accept-logout')).toHaveTextContent(logout);
      expect(container.querySelector('form[action="/auth/logout"]')).toHaveAttribute(
        'method',
        'post',
      );
      expect(screen.queryByTestId('accept-invitation')).not.toBeInTheDocument();
      if (locale === 'ar') expect(screen.getByTestId('root')).toHaveAttribute('dir', 'rtl');
    },
  );

  it('noLongerValid (F-107 AC-19) → ask the school again, nothing to retry', async () => {
    const user = userEvent.setup();
    renderWithIntl(
      <AcceptInvitationButton
        token={TOKEN}
        action={vi.fn().mockResolvedValue({ code: 'invitation.noLongerValid' })}
      />,
    );
    await user.click(screen.getByTestId('accept-invitation'));
    expect(await screen.findByTestId('accept-error')).toHaveTextContent(
      'Demandez une nouvelle invitation à votre école.',
    );
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('other codes keep the button for a retry', async () => {
    const user = userEvent.setup();
    const action = vi.fn().mockResolvedValue({ code: 'tenant.switchFailed' });
    renderWithIntl(<AcceptInvitationButton token={TOKEN} action={action} />);
    await user.click(screen.getByTestId('accept-invitation'));
    await waitFor(() => expect(screen.getByTestId('accept-error')).toBeInTheDocument());
    expect(screen.getByTestId('accept-invitation')).toBeEnabled();
  });
});
