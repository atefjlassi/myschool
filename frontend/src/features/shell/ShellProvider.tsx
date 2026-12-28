'use client';

import type { ReactNode } from 'react';
import { SidebarProvider } from '@/components/ui/sidebar';
import { rememberSidebar } from './sidebar-state';

/** State of the desktop menu; the server reads the preference cookie, the browser writes it. */
export function ShellProvider({
  defaultCollapsed = false,
  children,
}: {
  defaultCollapsed?: boolean;
  children: ReactNode;
}) {
  return (
    <SidebarProvider
      defaultOpen={!defaultCollapsed}
      onOpenChange={(open) => rememberSidebar(!open)}
    >
      {children}
    </SidebarProvider>
  );
}
