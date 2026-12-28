'use client';

import { ChevronDownIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
} from '@/components/ui/sidebar-menu';
import { useHydrated } from '@/components/use-hydrated';
import { Link, usePathname } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { isNavItemActive, type NavItem } from './nav-items';
import { NavHighlight } from './NavHighlight';
import { SectionIcon } from './SectionIcon';

const itemClass =
  'h-10 gap-2.5 px-1.5 group-data-[collapsible=icon]:p-0.5! group-data-placed/nav:data-active:bg-transparent';

/**
 * Navigation entries of the sidebar and of the phone sheet. `collapsed` clips each entry to its icon:
 * the name stays for screen readers and as a tooltip, and an item with a submenu links to its first
 * page.
 */
export function NavList({
  items,
  collapsed = false,
  onNavigate,
}: {
  items: NavItem[];
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const t = useTranslations('nav');
  const pathname = usePathname();
  return (
    <NavHighlight>
      <SidebarMenu className="gap-1">
        {items.map((item) => {
          if (item.children && !collapsed) {
            return <NavSection key={item.key} item={item} onNavigate={onNavigate} />;
          }
          const active = isNavItemActive(item.href, pathname);
          return (
            <SidebarMenuItem key={item.key}>
              <SidebarMenuButton
                isActive={active}
                className={itemClass}
                tooltip={collapsed ? t(item.key) : undefined}
                data-testid={`nav-${item.key}`}
                aria-current={active ? 'page' : undefined}
                render={<Link href={item.href} onClick={onNavigate} />}
              >
                <SectionIcon section={item.key} />
                <span>{t(item.key)}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          );
        })}
      </SidebarMenu>
    </NavHighlight>
  );
}

/** Item with a submenu: open on its own pages until the user opens or closes it. */
function NavSection({ item, onNavigate }: { item: NavItem; onNavigate?: () => void }) {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const hydrated = useHydrated();
  const listId = useId();
  const active = isNavItemActive(item.href, pathname);
  const [toggled, setToggled] = useState<boolean | null>(null);
  const open = toggled ?? active;
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        type="button"
        isActive={active && !open}
        className={itemClass}
        onClick={() => setToggled(!open)}
        disabled={!hydrated}
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        data-testid={`nav-${item.key}`}
      >
        <SectionIcon section={item.key} />
        <span>{t(item.key)}</span>
        <ChevronDownIcon
          aria-hidden
          className={cn('ms-auto transition-transform', open && 'rotate-180')}
        />
      </SidebarMenuButton>
      {open && (
        <SidebarMenuSub id={listId}>
          {item.children?.map((child) => {
            const current = isNavItemActive(child.href, pathname);
            return (
              <SidebarMenuSubItem key={child.key}>
                <SidebarMenuSubButton
                  isActive={current}
                  className="group-data-placed/nav:data-active:bg-transparent"
                  data-testid={child.testId}
                  aria-current={current ? 'page' : undefined}
                  render={<Link href={child.href} onClick={onNavigate} />}
                >
                  {t(child.key)}
                </SidebarMenuSubButton>
              </SidebarMenuSubItem>
            );
          })}
        </SidebarMenuSub>
      )}
    </SidebarMenuItem>
  );
}
