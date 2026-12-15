'use client';

import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';

type Result = { ok: true } | { ok: false; code: string; retryAfterSeconds?: number };

/**
 * AC-3 "Create my account": on success, tells the invitee to check their mailbox (Keycloak
 * sends the "choose your password" email). 429 shows the wait time, other codes their message.
 */
export function RequestAccountButton({
  token,
  action,
}: {
  token: string;
  action: (token: string) => Promise<Result>;
}) {
  const t = useTranslations('invitation.account');
  const tCodes = useTranslations('errors.codes');
  const [result, setResult] = useState<Result | null>(null);
  const [pending, startTransition] = useTransition();

  function submit() {
    startTransition(async () => setResult(await action(token)));
  }

  if (result?.ok) {
    return (
      <p
        role="status"
        data-testid="account-requested"
        className="rounded-md border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900"
      >
        {t('requested')}
      </p>
    );
  }

  const minutes =
    result && !result.ok && result.retryAfterSeconds !== undefined
      ? Math.max(1, Math.ceil(result.retryAfterSeconds / 60))
      : undefined;
  return (
    <div className="flex flex-col gap-2">
      <Button onClick={submit} disabled={pending} data-testid="request-account">
        {pending ? t('sending') : t('create')}
      </Button>
      <p className="text-xs text-muted-foreground">{t('hint')}</p>
      {result && !result.ok && (
        <p role="alert" data-testid="account-error" className="text-sm text-destructive">
          {result.code === 'request.rateLimited' && minutes !== undefined
            ? t('retryIn', { minutes })
            : tCodes.has(result.code)
              ? tCodes(result.code as 'unknown')
              : tCodes('unknown')}
        </p>
      )}
    </div>
  );
}
