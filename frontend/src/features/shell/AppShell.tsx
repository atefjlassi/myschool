import { pageMainClass } from '@/components/page-main-class';
import type { ReactNode } from 'react';
import { SidebarInset } from '@/components/ui/sidebar';
import type { CurrentUser } from '@/features/me/data';
import { AppHeader } from './AppHeader';
import { AppSidebar } from './AppSidebar';
import { navItemsFor } from './nav-items';
import { SectionTint } from './SectionTint';
import { ShellProvider } from './ShellProvider';
import { SidebarToggle } from './SidebarToggle';

/**
 * Shell layout (AC-21): full-height role-filtered sidebar, then the header above the main area.
 * Usable from 375 px.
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
    <ShellProvider defaultCollapsed={sidebarCollapsed}>
      <AppSidebar items={items} />
      <SidebarInset>
        <AppHeader
          me={me}
          activeTenantId={activeTenantId}
          navItems={items}
          leading={<SidebarToggle />}
        />
        <main id="main" className={pageMainClass}>
          {banners}
          <SectionTint>{children}</SectionTint>
        </main>
      </SidebarInset>
    </ShellProvider>
  );
}
