'use client';

import { ChevronLeftIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useHydrated } from '@/components/use-hydrated';
import { cn } from '@/lib/utils';
import { BrandMark } from './BrandMark';
import { NavList } from './NavList';
import type { NavItem } from './nav-items';
import { rememberSidebar } from './sidebar-state';

/**
 * Desktop sidebar (≥ 768 px), full height: logo, menu, and a handle on the edge that collapses it
 * to icons (docs/design/ui-redesign). Below 768 px, MobileNav shows the same items in a Sheet.
 */
export function AppSidebar({
  items,
  defaultCollapsed = false,
}: {
  items: NavItem[];
  /** Read from the preference cookie on the server. */
  defaultCollapsed?: boolean;
}) {
  const t = useTranslations('shell');
  const hydrated = useHydrated();
  const [collapsed, setCollapsed] = useState(defaultCollapsed);

  function toggle() {
    rememberSidebar(!collapsed);
    setCollapsed(!collapsed);
  }

  return (
    <aside
      data-testid="app-sidebar"
      data-collapsed={collapsed}
      className={cn(
        'sticky top-0 z-50 hidden h-dvh shrink-0 border-e border-dashed border-brand-300 bg-sidebar text-sidebar-foreground md:block dark:border-gray-700',
        collapsed ? 'w-18' : 'w-66',
      )}
    >
      <button
        type="button"
        onClick={toggle}
        disabled={!hydrated}
        aria-label={collapsed ? t('expandNavigation') : t('collapseNavigation')}
        data-testid="sidebar-toggle"
        className="absolute -inset-e-3.25 top-4.75 z-1 flex size-6.5 items-center justify-center rounded-full border border-brand-300 bg-white text-brand-600 outline-none hover:bg-brand-50 focus-visible:shadow-focus-ring dark:bg-gray-900 dark:text-brand-400"
      >
        <ChevronLeftIcon
          aria-hidden
          className={cn('size-4', collapsed ? 'rotate-180 rtl:rotate-0' : 'rtl:rotate-180')}
        />
      </button>
      <div className="flex h-full flex-col overflow-y-auto px-3 pb-3">
        <div
          className={cn('flex h-16 shrink-0 items-center', collapsed ? 'justify-center' : 'px-3')}
        >
          <BrandMark compact={collapsed} />
        </div>
        <nav aria-label={t('navigation')}>
          <NavList items={items} collapsed={collapsed} />
        </nav>
      </div>
    </aside>
  );
}
