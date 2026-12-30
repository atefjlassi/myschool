import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { LanguageSwitcher } from '@/features/shell/LanguageSwitcher';

/** Public frame of the invitation pages (no shell, no third-party resources). */
export function InvitationFrame({ children }: { children: ReactNode }) {
  const t = useTranslations('common');
  return (
    <div className="relative flex min-h-dvh flex-col">
      <header className="flex h-14 shrink-0 items-center justify-between px-4 lg:absolute lg:end-4 lg:top-0 lg:z-10">
        <span className="font-semibold lg:sr-only">{t('appName')}</span>
        <LanguageSwitcher />
      </header>
      <main className="flex flex-1 flex-col">{children}</main>
    </div>
  );
}
