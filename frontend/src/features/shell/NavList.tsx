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
import { isItemActive, isNavItemActive, type NavItem } from './nav-items';
import { NavHighlight } from './NavHighlight';
import { NavIcon } from './SectionIcon';

/** The current item is on the light highlight, also under the mouse. `joined`: it reaches the page. */
const currentClass = (joined: boolean) =>
  cn(
    'rounded-xl data-active:bg-background data-active:font-semibold data-active:text-foreground data-active:ring-ring data-active:hover:bg-background data-active:hover:text-foreground data-active:active:bg-background data-active:active:text-foreground group-data-placed/nav:data-active:bg-transparent group-data-placed/nav:data-active:hover:bg-transparent',
    joined && 'rounded-e-none focus-visible:ring-inset',
  );

/** The icon stays in place when the menu collapses. */
const itemClass = (joined: boolean) =>
  cn(
    'h-11 gap-3 px-3 font-medium group-data-[collapsible=icon]:h-11! group-data-[collapsible=icon]:w-full! group-data-[collapsible=icon]:px-3! [&>span>svg]:size-5',
    currentClass(joined),
  );

/**
 * Navigation entries of the sidebar and of the phone sheet. `collapsed` clips each entry to its icon:
 * the name stays for screen readers and as a tooltip, and an item with a submenu links to its first
 * page.
 */
export function NavList({
  items,
  collapsed = false,
  joined = false,
  onNavigate,
}: {
  items: NavItem[];
  collapsed?: boolean;
  /** The menu touches the page: the current item becomes a tab of it. */
  joined?: boolean;
  onNavigate?: () => void;
}) {
  const t = useTranslations('nav');
  const pathname = usePathname();
  return (
    <NavHighlight joined={joined}>
      <SidebarMenu className="gap-1">
        {items.map((item) => {
          if (item.children && !collapsed) {
            return (
              <NavSection key={item.key} item={item} joined={joined} onNavigate={onNavigate} />
            );
          }
          const active = isItemActive(item, pathname);
          return (
            <SidebarMenuItem key={item.key} className="has-[>[data-active]]:z-2">
              <SidebarMenuButton
                isActive={active}
                className={itemClass(joined)}
                tooltip={collapsed ? t(item.key) : undefined}
                data-testid={`nav-${item.key}`}
                aria-current={active ? 'page' : undefined}
                render={<Link href={item.href} onClick={onNavigate} />}
              >
                <NavIcon section={item.key} />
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
function NavSection({
  item,
  joined,
  onNavigate,
}: {
  item: NavItem;
  joined: boolean;
  onNavigate?: () => void;
}) {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const hydrated = useHydrated();
  const listId = useId();
  const active = isItemActive(item, pathname);
  const [toggled, setToggled] = useState<boolean | null>(null);
  const open = toggled ?? active;
  return (
    <SidebarMenuItem className="has-[>[data-active]]:z-2">
      <SidebarMenuButton
        type="button"
        isActive={active && !open}
        className={itemClass(joined)}
        onClick={() => setToggled(!open)}
        disabled={!hydrated}
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        data-testid={`nav-${item.key}`}
      >
        <NavIcon section={item.key} />
        <span>{t(item.key)}</span>
        <ChevronDownIcon
          aria-hidden
          className={cn('ms-auto transition-transform', open && 'rotate-180')}
        />
      </SidebarMenuButton>
      {open && (
        <SidebarMenuSub
          id={listId}
          className={cn('pt-1', joined ? 'ms-8 me-0 border-s-0 px-0' : 'ms-5.5')}
        >
          {item.children?.map((child) => {
            const current = isNavItemActive(child.href, pathname);
            return (
              <SidebarMenuSubItem key={child.key} className="has-[>[data-active]]:z-2">
                <SidebarMenuSubButton
                  isActive={current}
                  className={cn('h-10 px-3 font-medium', currentClass(joined))}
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
