'use client';

import { CheckIcon, CopyIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import type { IssuedInvitation } from './types';

/**
 * AC-2: the invitation link, shown once (create/resend responses only), with a copy button and
 * the email delivery status. Never stored in the browser beyond this dialog.
 */
export function InvitationLinkDialog({
  issued,
  onClose,
}: {
  issued: IssuedInvitation | null;
  onClose: () => void;
}) {
  const t = useTranslations('platform.invitations.link');
  const [copied, setCopied] = useState<'ok' | 'failed' | null>(null);

  async function copy() {
    if (!issued) return;
    try {
      await navigator.clipboard.writeText(issued.invitationUrl);
      setCopied('ok');
    } catch {
      setCopied('failed');
    }
  }

  return (
    <Dialog
      open={issued !== null}
      onOpenChange={(open) => {
        if (!open) {
          setCopied(null);
          onClose();
        }
      }}
    >
      <DialogContent closeLabel={t('close')} data-testid="invitation-link-dialog">
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>{t('description', { email: issued?.email ?? '' })}</DialogDescription>
        </DialogHeader>
        <div className="flex gap-2">
          <Input
            readOnly
            dir="ltr"
            value={issued?.invitationUrl ?? ''}
            aria-label={t('linkLabel')}
            data-testid="invitation-link"
            onFocus={(e) => e.currentTarget.select()}
          />
          <Button onClick={copy} data-testid="invitation-link-copy">
            {copied === 'ok' ? <CheckIcon /> : <CopyIcon />}
            {copied === 'ok' ? t('copied') : t('copy')}
          </Button>
        </div>
        {copied === 'failed' && <p className="text-sm text-destructive">{t('copyFailed')}</p>}
        <p
          data-testid="invitation-email-delivery"
          data-delivery={issued?.emailDelivery}
          className={
            issued?.emailDelivery === 'FAILED'
              ? 'rounded-md bg-red-50 p-3 text-sm text-red-900'
              : 'rounded-md bg-emerald-50 p-3 text-sm text-emerald-900'
          }
        >
          {issued?.emailDelivery === 'FAILED' ? t('emailFailed') : t('emailSent')}
        </p>
        <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">{t('shownOnce')}</p>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => {
              setCopied(null);
              onClose();
            }}
            data-testid="invitation-link-close"
          >
            {t('close')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
