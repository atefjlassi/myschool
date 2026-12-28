import { MailCheckIcon, TriangleAlertIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
      <Card data-testid="invitation-preview" data-state={view.state} className="w-full max-w-lg">
        <CardHeader>
          <CardTitle>
            <h1 className="flex items-center gap-2">
              <TriangleAlertIcon aria-hidden className="size-5 shrink-0 text-warning" />
              {t(`states.${key}.title`)}
            </h1>
          </CardTitle>
          <CardDescription data-testid="invitation-state-message">
            {t(`states.${key}.description`)}
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const { preview } = view;
  const org = preview.organization!;
  return (
    <Card data-testid="invitation-preview" data-state="VALID" className="w-full max-w-lg">
      <CardHeader>
        <CardTitle>
          <h1 className="flex items-center gap-2">
            <MailCheckIcon aria-hidden className="size-5 shrink-0 text-success" />
            {t('valid.title')}
          </h1>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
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
      </CardContent>
    </Card>
  );
}
