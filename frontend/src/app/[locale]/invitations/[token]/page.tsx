import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { buttonVariants } from '@/components/ui/button';
import { getInvitationPreview } from '@/features/invitations/data';
import { InvitationFrame } from '@/features/invitations/InvitationFrame';
import {
  InvitationPreviewCard,
  type PreviewView,
  previewViewOf,
} from '@/features/invitations/InvitationPreviewCard';
import { RequestAccountButton } from '@/features/invitations/RequestAccountButton';
import { loginToAcceptHref } from '@/features/invitations/token';
import { clientIp, invitationPreviewLimiter } from '@/lib/rate-limit';
import { requestAccount } from './actions';

/** The URL holds a secret: Referer is the origin only (`strict-origin`, also sent as a header by proxy.ts), never indexed. */
export const metadata: Metadata = {
  referrer: 'strict-origin',
  robots: { index: false, follow: false },
};

/**
 * PUBLIC invitation preview (AC-5, F-004 §6.3): valid → "Create my account" (AC-3) or
 * "I already have an account" → login → accept (AC-4); otherwise a clear FR/AR message.
 * Rate-limited per client IP (30/min) before calling the backend.
 */
export default async function InvitationPage({
  params,
}: PageProps<'/[locale]/invitations/[token]'>) {
  const { locale, token } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('invitation');

  let view: PreviewView;
  if (!invitationPreviewLimiter().check(clientIp(await headers())).allowed) {
    view = { state: 'RATE_LIMITED' };
  } else {
    view = previewViewOf(await getInvitationPreview(token));
  }

  return (
    <InvitationFrame>
      <InvitationPreviewCard view={view}>
        <div className="flex flex-col gap-6 border-t pt-6">
          <div className="flex flex-col gap-3">
            <h2 className="font-heading text-lg font-semibold">{t('newAccount')}</h2>
            <RequestAccountButton token={token} action={requestAccount} />
          </div>
          <div className="flex flex-col gap-3 border-t pt-6">
            <h2 className="font-heading text-lg font-semibold">{t('existingAccount')}</h2>
            {/* Full navigation: /auth/login is a route handler. */}
            <a
              className={buttonVariants({ variant: 'outline' })}
              href={loginToAcceptHref(locale, token)}
              data-testid="login-to-accept"
            >
              {t('login')}
            </a>
          </div>
        </div>
      </InvitationPreviewCard>
    </InvitationFrame>
  );
}
