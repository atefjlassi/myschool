import type { ReactNode } from 'react';
import type { CurrentUser } from '@/features/me/data';
import { AppHeader } from './AppHeader';
import { AppSidebar } from './AppSidebar';
import { navItemsFor } from './nav-items';

/** Shell layout (AC-21): header, role-filtered sidebar, main area. Usable from 375 px. */
export function AppShell({
  me,
  activeTenantId,
  banners,
  children,
}: {
  me: CurrentUser;
  activeTenantId: string | null;
  /** Tenant banners (suspended, plan expiry) shown above the page content. */
  banners?: ReactNode;
  children: ReactNode;
}) {
  const items = navItemsFor(me.roles);
  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader me={me} activeTenantId={activeTenantId} navItems={items} />
      <div className="flex flex-1">
        <AppSidebar items={items} />
        <main id="main" className="min-w-0 flex-1 p-4 sm:p-6">
          {banners}
          {children}
        </main>
      </div>
    </div>
  );
}
