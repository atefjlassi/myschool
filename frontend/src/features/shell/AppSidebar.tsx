'use client';

import { useTranslations } from 'next-intl';
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarHeader,
  useSidebar,
} from '@/components/ui/sidebar';
import { BrandMark } from './BrandMark';
import { NavList } from './NavList';
import type { NavItem } from './nav-items';

/** Desktop menu (from 768 px). Below that, `MobileNav` shows the same items in a Sheet. */
export function AppSidebar({ items }: { items: NavItem[] }) {
  const t = useTranslations('shell');
  const collapsed = useSidebar().state === 'collapsed';
  return (
    <Sidebar className="border-e-0" data-testid="app-sidebar" data-collapsed={collapsed}>
      <SidebarHeader className="h-14 justify-center px-4">
        <BrandMark />
      </SidebarHeader>
      <SidebarContent>
        {/* To the edge of the page, with room for the curve above the first item. */}
        <SidebarGroup className="py-4 ps-2.5 pe-0">
          <nav aria-label={t('navigation')}>
            <NavList items={items} collapsed={collapsed} joined />
          </nav>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
}
