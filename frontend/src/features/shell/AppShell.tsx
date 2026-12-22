import type { ReactNode } from 'react';
import type { CurrentUser } from '@/features/me/data';
import { AppHeader } from './AppHeader';
import { AppSidebar } from './AppSidebar';
import { navItemsFor } from './nav-items';

/**
 * Shell layout (AC-21, docs/design/ui-redesign): full-height role-filtered sidebar, then the header
 * above the main area. Usable from 375 px.
 */
export function AppShell({
  me,
  activeTenantId,
  sidebarCollapsed,
  banners,
  children,
}: {
  me: CurrentUser;
  activeTenantId: string | null;
  sidebarCollapsed: boolean;
  /** Tenant banners (suspended, plan expiry) shown above the page content. */
  banners?: ReactNode;
  children: ReactNode;
}) {
  const items = navItemsFor(me.roles);
  return (
    <div className="flex min-h-dvh">
      <AppSidebar items={items} defaultCollapsed={sidebarCollapsed} />
      <div className="flex min-w-0 flex-1 flex-col">
        <AppHeader me={me} activeTenantId={activeTenantId} navItems={items} />
        <main id="main" className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
          {banners}
          {children}
        </main>
      </div>
    </div>
  );
}
