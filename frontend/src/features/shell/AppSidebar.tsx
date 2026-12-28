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
    <Sidebar data-testid="app-sidebar" data-collapsed={collapsed}>
      <SidebarHeader className="h-14 justify-center">
        <BrandMark />
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <nav aria-label={t('navigation')}>
            <NavList items={items} collapsed={collapsed} />
          </nav>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
}
