'use client';

import { useTranslations } from 'next-intl';
import { useEffect } from 'react';
import { StatusPage } from '@/components/status-page';
import { Button } from '@/components/ui/button';

/** Shared body of the `error.tsx` boundaries (translated, retry). */
export function ErrorBoundaryContent({ error, retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations('errors');
  useEffect(() => {
    // Digest only: the message may contain server details.
    const digest = (error as { digest?: string } | null)?.digest;
    console.error('Render error', digest ?? '(client)');
  }, [error]);
  return (
    <StatusPage
      testId="error-boundary"
      title={t('generic.title')}
      description={t('generic.description')}
    >
      <Button onClick={() => retry()}>{t('retry')}</Button>
    </StatusPage>
  );
}
