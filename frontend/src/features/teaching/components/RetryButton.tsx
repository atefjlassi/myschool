'use client';

import { RotateCwIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { useHydrated } from '@/components/use-hydrated';
import { useRouter } from '@/i18n/navigation';

/** Loads the page again, without leaving it. */
export function RetryButton() {
  const t = useTranslations('errors');
  const router = useRouter();
  const hydrated = useHydrated();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="outline"
      className="max-md:min-h-11"
      disabled={!hydrated || pending}
      onClick={() => startTransition(() => router.refresh())}
      data-testid="retry"
    >
      <RotateCwIcon data-icon="inline-start" aria-hidden />
      {t('retry')}
    </Button>
  );
}
