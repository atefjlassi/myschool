'use client';

import { useTranslations } from 'next-intl';
import { Board, chalkClass } from '@/components/Board';
import { clearStoredDrafts } from '@/components/draft-storage';
import { Button } from '@/components/ui/button';

/** Whole page of somebody whose last access was stopped (F-107 AC-23). They can only sign out. */
export function AccessStopped() {
  const t = useTranslations('staff.accessStopped');
  return (
    <main data-testid="access-stopped" className="flex min-h-dvh flex-col">
      <Board className="flex flex-1 flex-col items-center justify-center gap-4 px-6 py-16 text-center">
        <h1 className={`text-3xl leading-tight md:text-4xl ${chalkClass}`}>{t('title')}</h1>
        <p className="max-w-prose text-base">{t('text')}</p>
        <form action="/auth/logout" method="post" onSubmit={clearStoredDrafts}>
          <Button
            type="submit"
            variant="outline"
            size="lg"
            className="text-foreground"
            data-testid="access-stopped-logout"
          >
            {t('logout')}
          </Button>
        </form>
      </Board>
    </main>
  );
}
