'use client';

import { useTranslations } from 'next-intl';
import { SidebarTrigger, useSidebar } from '@/components/ui/sidebar';
import { useHydrated } from '@/components/use-hydrated';

/** Collapses the desktop menu to icons and back (also Ctrl or Cmd + B). */
export function SidebarToggle() {
  const t = useTranslations('shell');
  const { state } = useSidebar();
  const hydrated = useHydrated();
  return (
    <SidebarTrigger
      disabled={!hydrated}
      aria-label={state === 'collapsed' ? t('expandNavigation') : t('collapseNavigation')}
      data-testid="sidebar-toggle"
      className="hidden md:inline-flex"
    />
  );
}
