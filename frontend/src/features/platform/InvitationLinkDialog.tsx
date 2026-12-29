'use client';

import { ResultToast } from '@/components/ResultToast';
import { CheckIcon, CircleAlertIcon, CircleCheckIcon, CopyIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Notice } from '@/components/Notice';
import { Alert, AlertDescription } from '@/components/ui/alert';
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
  const emailFailed = issued?.emailDelivery === 'FAILED';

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
            {copied === 'ok' ? (
              <CheckIcon data-icon="inline-start" />
            ) : (
              <CopyIcon data-icon="inline-start" />
            )}
            {copied === 'ok' ? t('copied') : t('copy')}
          </Button>
        </div>
        {copied === 'failed' && <ResultToast tone="destructive" text={t('copyFailed')} />}
        <Alert
          role={undefined}
          variant={emailFailed ? 'destructive' : 'success'}
          data-testid="invitation-email-delivery"
          data-delivery={issued?.emailDelivery}
        >
          {emailFailed ? <CircleAlertIcon aria-hidden /> : <CircleCheckIcon aria-hidden />}
          <AlertDescription>{emailFailed ? t('emailFailed') : t('emailSent')}</AlertDescription>
        </Alert>
        <Notice tone="warning">{t('shownOnce')}</Notice>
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
