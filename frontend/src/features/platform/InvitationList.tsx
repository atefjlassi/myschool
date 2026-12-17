'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { formatDateTime } from '@/lib/dates';
import { ActionErrorMessage } from './ActionErrorMessage';
import type { ButtonActionResult } from './action-state';
import { InvitationStatusBadge } from './StatusBadge';
import type { InvitationSummary, IssuedInvitation } from './types';

type RefAction = (input: {
  organizationId: string;
  invitationId: string;
}) => Promise<ButtonActionResult>;

/**
 * AC-6: invitations with their computed status; pending ones (expired included) can be resent
 * (new link, shown once) or revoked (with confirmation).
 */
export function InvitationList({
  organizationId,
  invitations,
  resend,
  revoke,
  onIssued,
}: {
  organizationId: string;
  invitations: InvitationSummary[];
  resend: RefAction;
  revoke: RefAction;
  onIssued: (issued: IssuedInvitation) => void;
}) {
  const t = useTranslations('platform.invitations');
  const locale = useLocale();
  const [errorCode, setErrorCode] = useState<string | undefined>();
  const [revoking, setRevoking] = useState<InvitationSummary | null>(null);
  const [pending, startTransition] = useTransition();

  function run(action: RefAction, invitationId: string, after?: () => void) {
    setErrorCode(undefined);
    startTransition(async () => {
      const result = await action({ organizationId, invitationId });
      after?.();
      if (!result.ok) setErrorCode(result.code);
      else if (result.issued) onIssued(result.issued);
    });
  }

  if (invitations.length === 0) {
    return (
      <p data-testid="invitations-empty" className="text-sm text-muted-foreground">
        {t('empty')}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <ActionErrorMessage code={errorCode} testId="invitation-error" preferField />
      <ul data-testid="invitation-list" className="flex flex-col divide-y rounded-lg border">
        {invitations.map((inv) => {
          const pendingStatus = inv.status === 'PENDING' || inv.status === 'EXPIRED';
          return (
            <li
              key={inv.id}
              data-testid={`invitation-${inv.id}`}
              className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex min-w-0 flex-col gap-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span dir="ltr" className="truncate font-medium" data-testid="invitation-email">
                    {inv.email}
                  </span>
                  <InvitationStatusBadge status={inv.status} />
                </span>
                <span className="text-xs text-muted-foreground">
                  {t('meta', {
                    language: t(`form.languages.${inv.language}`),
                    sentCount: inv.sentCount,
                    lastSentAt: formatDateTime(inv.lastSentAt, locale),
                    expiresAt: formatDateTime(inv.expiresAt, locale),
                  })}
                </span>
              </div>
              {pendingStatus && (
                <span className="flex shrink-0 gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={pending}
                    onClick={() => run(resend, inv.id)}
                    data-testid="invitation-resend"
                  >
                    {t('resend')}
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={pending}
                    onClick={() => setRevoking(inv)}
                    data-testid="invitation-revoke"
                  >
                    {t('revoke')}
                  </Button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <Dialog open={revoking !== null} onOpenChange={(o) => !o && setRevoking(null)}>
        <DialogContent closeLabel={t('cancel')} data-testid="revoke-confirm">
          <DialogHeader>
            <DialogTitle>{t('revokeConfirm.title')}</DialogTitle>
            <DialogDescription>
              {t('revokeConfirm.description', { email: revoking?.email ?? '' })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRevoking(null)}>
              {t('cancel')}
            </Button>
            <Button
              variant="destructive"
              disabled={pending}
              data-testid="revoke-confirm-button"
              onClick={() => revoking && run(revoke, revoking.id, () => setRevoking(null))}
            >
              {t('revoke')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
