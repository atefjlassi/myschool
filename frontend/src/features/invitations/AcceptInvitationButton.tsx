'use client';

import { CircleAlertIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, useSyncExternalStore, useTransition } from 'react';
import { clearStoredDrafts } from '@/components/draft-storage';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

const noSubscription = () => () => undefined;

/**
 * Codes that only another account can fix, so the retry button becomes a logout: the invitee is
 * signed in with another account than the invited one (`emailMismatch`, F-004), or this account
 * already belongs to another organization (`accountInOtherOrganization`, F-006 AC-7, ADR-0013).
 */
const LOGOUT_CODES: ReadonlySet<string> = new Set([
  'invitation.emailMismatch',
  'invitation.accountInOtherOrganization',
]);

/** Nothing to try again: the school has to send another invitation (F-107 AC-19). */
const FINAL_CODES: ReadonlySet<string> = new Set(['invitation.noLongerValid']);

/**
 * Accept step (AC-3/AC-4): one confirmation click. A `LOGOUT_CODES` error offers a logout so the
 * invitee can sign in with another account (no email is echoed back).
 */
export function AcceptInvitationButton({
  token,
  action,
}: {
  token: string;
  action: (token: string) => Promise<{ code: string } | null>;
}) {
  const t = useTranslations('invitation.accept');
  const tCodes = useTranslations('errors.codes');
  const [code, setCode] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // Disabled until hydrated: a click on the server-rendered button would otherwise do nothing.
  const hydrated = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );

  function accept() {
    setCode(null);
    startTransition(async () => {
      const result = await action(token);
      if (result) setCode(result.code);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {code && (
        <Alert variant="destructive" role="alert" data-testid="accept-error" data-code={code}>
          <CircleAlertIcon aria-hidden />
          <AlertDescription>
            {tCodes.has(code) ? tCodes(code as 'unknown') : tCodes('unknown')}
          </AlertDescription>
        </Alert>
      )}
      {code && LOGOUT_CODES.has(code) ? (
        <form action="/auth/logout" method="post" onSubmit={clearStoredDrafts}>
          <Button type="submit" variant="outline" data-testid="accept-logout">
            {t('switchAccount')}
          </Button>
        </form>
      ) : code && FINAL_CODES.has(code) ? null : (
        <Button onClick={accept} disabled={pending || !hydrated} data-testid="accept-invitation">
          {pending ? t('accepting') : t('confirm')}
        </Button>
      )}
    </div>
  );
}
