'use client';

import NextLink from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { tabClass } from '@/components/NavTabs';
import { cn } from '@/lib/utils';
import { CONSOLE_AUDIT, CONSOLE_ORGANIZATIONS } from './paths';

const LINKS = [
  ['organizations', CONSOLE_ORGANIZATIONS],
  ['audit', CONSOLE_AUDIT],
] as const;

/** Pages of the console, then the way back to the app. The console is French only. */
export function PlatformNav() {
  const t = useTranslations('platform.nav');
  const pathname = usePathname();
  const link = cn(tabClass, 'h-14 max-md:h-14');
  return (
    <nav aria-label={t('label')} className="flex min-w-0 flex-1 gap-5 overflow-x-auto">
      {LINKS.map(([key, href]) => (
        <NextLink
          key={key}
          href={href}
          aria-current={pathname.startsWith(href) ? 'page' : undefined}
          data-testid={`platform-nav-${key}`}
          className={link}
        >
          {t(key)}
        </NextLink>
      ))}
      <NextLink href="/fr" className={link}>
        {t('backToApp')}
      </NextLink>
    </nav>
  );
}
