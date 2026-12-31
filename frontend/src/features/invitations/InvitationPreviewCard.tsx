import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Board, chalkClass } from '@/components/Board';
import { Notice } from '@/components/Notice';
import { organizationName } from '@/features/me/org-name';
import { BrandMark } from '@/features/shell/BrandMark';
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
      /** Sent by a school to its staff (F-107 AC-18): the school helps, not MySchool. */
      fromSchool?: boolean;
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
            fromSchool: result.preview.role !== 'OWNER',
          };
    case 'notFound':
      return { state: 'NOT_FOUND' };
    case 'rateLimited':
      return { state: 'RATE_LIMITED' };
    default:
      return { state: 'ERROR' };
  }
}

/** The invitation on the board, and beside it the organization, role and validity when VALID, else why not. */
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
    const bySchool = `states.${key}.descriptionSchool` as 'states.expired.descriptionSchool';
    return (
      <Layout state={view.state} title={t(`states.${key}.title`)}>
        <Notice tone="warning" testId="invitation-state-message">
          {view.fromSchool && t.has(bySchool) ? t(bySchool) : t(`states.${key}.description`)}
        </Notice>
      </Layout>
    );
  }

  const { preview } = view;
  const org = preview.organization!;
  return (
    <Layout state="VALID" title={t('valid.title')}>
      <div className="flex flex-col gap-2">
        <p className="text-lg leading-snug font-medium" data-testid="invitation-organization">
          {t('valid.description', {
            organization: organizationName(org, locale),
            role: tRoles(preview.role),
          })}
        </p>
        {preview.expiresAt && (
          <p className="text-muted-foreground" data-testid="invitation-expires">
            {t('valid.expiresAt', { date: formatDateTime(preview.expiresAt, locale) })}
          </p>
        )}
      </div>
      {children}
    </Layout>
  );
}

function Layout({
  state,
  title,
  children,
}: {
  state: PreviewView['state'];
  title: string;
  children: ReactNode;
}) {
  return (
    <div
      data-testid="invitation-preview"
      data-state={state}
      className="grid flex-1 max-lg:content-start lg:grid-cols-2"
    >
      <Board className="flex flex-col px-6 pt-8 pb-14 lg:px-14 lg:pt-6 lg:pb-32">
        <div className="max-lg:hidden">
          <BrandMark />
        </div>
        <h1
          className={`max-w-lg text-3xl leading-tight text-balance lg:mt-auto lg:text-5xl ${chalkClass}`}
        >
          {title}
        </h1>
      </Board>
      <div className="flex flex-col justify-center px-6 py-10 lg:px-14">
        <div className="flex w-full max-w-md flex-col gap-8">{children}</div>
      </div>
    </div>
  );
}
