'use client';

import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';

/**
 * Codes that only another account can fix, so the retry button becomes a logout: the invitee is
 * signed in with another account than the invited one (`emailMismatch`, F-004), or this account
 * already belongs to another organization (`accountInOtherOrganization`, F-006 AC-7, ADR-0013).
 */
const LOGOUT_CODES: ReadonlySet<string> = new Set([
  'invitation.emailMismatch',
  'invitation.accountInOtherOrganization',
]);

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

  function accept() {
    setCode(null);
    startTransition(async () => {
      const result = await action(token);
      if (result) setCode(result.code);
    });
  }

  return (
    <div className="flex flex-col gap-3">
      {code && (
        <p
          role="alert"
          data-testid="accept-error"
          data-code={code}
          className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive"
        >
          {tCodes.has(code) ? tCodes(code as 'unknown') : tCodes('unknown')}
        </p>
      )}
      {code && LOGOUT_CODES.has(code) ? (
        <form action="/auth/logout" method="post">
          <Button type="submit" variant="outline" data-testid="accept-logout">
            {t('switchAccount')}
          </Button>
        </form>
      ) : (
        <Button onClick={accept} disabled={pending} data-testid="accept-invitation">
          {pending ? t('accepting') : t('confirm')}
        </Button>
      )}
    </div>
  );
}
