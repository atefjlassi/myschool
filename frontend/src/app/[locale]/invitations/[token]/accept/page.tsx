import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { AcceptInvitationButton } from '@/features/invitations/AcceptInvitationButton';
import { getInvitationPreview } from '@/features/invitations/data';
import { InvitationFrame } from '@/features/invitations/InvitationFrame';
import { InvitationPreviewCard, previewViewOf } from '@/features/invitations/InvitationPreviewCard';
import { requireSession } from '@/lib/auth/get-session';
import { acceptInvitation } from './actions';

export const metadata: Metadata = {
  referrer: 'strict-origin',
  robots: { index: false, follow: false },
};

/**
 * Accept step (AC-3, AC-4, F-004 §6.5). Needs a session: without one (e.g. right after
 * Keycloak's "choose your password" page) the proxy and `requireSession` start a normal login
 * that returns here.
 */
export default async function AcceptInvitationPage({
  params,
}: PageProps<'/[locale]/invitations/[token]/accept'>) {
  const { locale, token } = await params;
  setRequestLocale(locale);
  await requireSession();
  const t = await getTranslations('invitation.accept');
  const view = previewViewOf(await getInvitationPreview(token));

  return (
    <InvitationFrame>
      <InvitationPreviewCard view={view}>
        <div className="flex flex-col gap-3 border-t pt-4" data-testid="accept-step">
          <p className="text-sm text-muted-foreground">{t('description')}</p>
          <AcceptInvitationButton token={token} action={acceptInvitation} />
        </div>
      </InvitationPreviewCard>
    </InvitationFrame>
  );
}
