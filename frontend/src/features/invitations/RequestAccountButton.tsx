'use client';

import { ResultToast } from '@/components/ResultToast';
import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { Notice } from '@/components/Notice';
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
      <Notice tone="success" role="status" testId="account-requested">
        {t('requested')}
      </Notice>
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
      <p className="text-sm text-muted-foreground">{t('hint')}</p>
      {result && !result.ok && (
        <ResultToast
          tone="destructive"
          text={
            result.code === 'request.rateLimited' && minutes !== undefined
              ? t('retryIn', { minutes })
              : tCodes.has(result.code)
                ? tCodes(result.code as 'unknown')
                : tCodes('unknown')
          }
          trigger={result}
          testId="account-error"
        />
      )}
    </div>
  );
}
