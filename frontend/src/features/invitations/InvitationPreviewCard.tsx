import { MailCheckIcon, TriangleAlertIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { organizationName } from '@/features/me/org-name';
import { formatDateTime } from '@/lib/dates';
import type { InvitationPreview } from './data';

/** What the page shows: an API state, or a BFF-side condition. */
export type PreviewView =
  | { state: 'VALID'; preview: InvitationPreview }
  | {
      state:
        | 'EXPIRED'
        | 'ACCEPTED'
        | 'REVOKED'
        | 'ORGANIZATION_UNAVAILABLE'
        | 'NOT_FOUND'
        | 'RATE_LIMITED'
        | 'ERROR';
    };

/** Message key per state (AC-5: clear FR/AR text, nothing about the organization if not VALID). */
const STATE_KEY = {
  EXPIRED: 'expired',
  ACCEPTED: 'accepted',
  REVOKED: 'revoked',
  ORGANIZATION_UNAVAILABLE: 'organizationUnavailable',
  NOT_FOUND: 'notFound',
  RATE_LIMITED: 'rateLimited',
  ERROR: 'error',
} as const;

export function previewViewOf(
  result:
    | { kind: 'preview'; preview: InvitationPreview }
    | { kind: 'notFound' }
    | { kind: 'rateLimited' }
    | { kind: 'error' },
): PreviewView {
  switch (result.kind) {
    case 'preview':
      return result.preview.state === 'VALID' && result.preview.organization
        ? { state: 'VALID', preview: result.preview }
        : {
            state: result.preview.state === 'VALID' ? 'ERROR' : result.preview.state,
          };
    case 'notFound':
      return { state: 'NOT_FOUND' };
    case 'rateLimited':
      return { state: 'RATE_LIMITED' };
    default:
      return { state: 'ERROR' };
  }
}

/** Public invitation card (FR/AR): organization + role + validity when VALID, else why not. */
export function InvitationPreviewCard({
  view,
  children,
}: {
  view: PreviewView;
  /** Actions shown for a valid invitation. */
  children?: ReactNode;
}) {
  const t = useTranslations('invitation');
  const tRoles = useTranslations('roles');
  const locale = useLocale();

  if (view.state !== 'VALID') {
    const key = STATE_KEY[view.state];
    return (
      <section
        data-testid="invitation-preview"
        data-state={view.state}
        className="flex w-full max-w-lg flex-col gap-3 rounded-lg border bg-card p-6"
      >
        <h1 className="flex items-center gap-2 text-xl font-semibold">
          <TriangleAlertIcon aria-hidden className="size-5 shrink-0 text-amber-600" />
          {t(`states.${key}.title`)}
        </h1>
        <p data-testid="invitation-state-message" className="text-muted-foreground">
          {t(`states.${key}.description`)}
        </p>
      </section>
    );
  }

  const { preview } = view;
  const org = preview.organization!;
  return (
    <section
      data-testid="invitation-preview"
      data-state="VALID"
      className="flex w-full max-w-lg flex-col gap-4 rounded-lg border bg-card p-6"
    >
      <h1 className="flex items-center gap-2 text-xl font-semibold">
        <MailCheckIcon aria-hidden className="size-5 shrink-0 text-emerald-600" />
        {t('valid.title')}
      </h1>
      <p data-testid="invitation-organization">
        {t('valid.description', {
          organization: organizationName(org, locale),
          role: tRoles(preview.role),
        })}
      </p>
      {preview.expiresAt && (
        <p className="text-sm text-muted-foreground" data-testid="invitation-expires">
          {t('valid.expiresAt', { date: formatDateTime(preview.expiresAt, locale) })}
        </p>
      )}
      {children}
    </section>
  );
}
