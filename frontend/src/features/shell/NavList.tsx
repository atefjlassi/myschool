'use client';

import {
  BanknoteIcon,
  ChevronDownIcon,
  GraduationCapIcon,
  LayoutGridIcon,
  type LucideIcon,
  SchoolIcon,
  Settings2Icon,
  UsersIcon,
  UtensilsIcon,
  WalletIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { useHydrated } from '@/components/use-hydrated';
import { Link, usePathname } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { isNavItemActive, type NavItem, type NavKey } from './nav-items';

const ICONS: Record<NavKey, LucideIcon> = {
  home: LayoutGridIcon,
  students: GraduationCapIcon,
  families: UsersIcon,
  payments: BanknoteIcon,
  classes: SchoolIcon,
  services: UtensilsIcon,
  feePlan: WalletIcon,
  settings: Settings2Icon,
};

/**
 * Navigation entries of the sidebar and of the phone sheet. The current page gets
 * `aria-current="page"` and the solid style. `collapsed` shows icons only: names stay for screen
 * readers and as tooltips, and an item with a submenu links to its first page.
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
    <ul className="flex flex-col gap-1">
      {items.map((item) => {
        if (item.children && !collapsed) {
          return <NavSection key={item.key} item={item} onNavigate={onNavigate} />;
        }
        const Icon = ICONS[item.key];
        const active = isNavItemActive(item.href, pathname);
        return (
          <li key={item.key}>
            <Link
              href={item.href}
              onClick={onNavigate}
              data-testid={`nav-${item.key}`}
              aria-current={active ? 'page' : undefined}
              title={collapsed ? t(item.key) : undefined}
              className={cn(
                'menu-item',
                active ? 'menu-item-active' : 'menu-item-inactive',
                collapsed && 'justify-center px-0',
              )}
            >
              <Icon aria-hidden className="size-5 shrink-0" />
              <span className={collapsed ? 'sr-only' : undefined}>{t(item.key)}</span>
            </Link>
          </li>
        );
      })}
    </ul>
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
  const Icon = ICONS[item.key];
  return (
    <li>
      <button
        type="button"
        onClick={() => setToggled(!open)}
        disabled={!hydrated}
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        data-testid={`nav-${item.key}`}
        className={cn('menu-item', active && !open ? 'menu-item-section' : 'menu-item-inactive')}
      >
        <Icon aria-hidden className="size-5 shrink-0" />
        <span className="flex-1">{t(item.key)}</span>
        <ChevronDownIcon
          aria-hidden
          className={cn('size-4 shrink-0 transition-transform', open && 'rotate-180')}
        />
      </button>
      {open && (
        <ul
          id={listId}
          className="ms-5.5 mt-1 flex flex-col gap-0.5 border-s border-gray-200 ps-2.5 dark:border-gray-800"
        >
          {item.children?.map((child) => {
            const current = isNavItemActive(child.href, pathname);
            return (
              <li key={child.key}>
                <Link
                  href={child.href}
                  onClick={onNavigate}
                  data-testid={child.testId}
                  aria-current={current ? 'page' : undefined}
                  className={cn('menu-item', current ? 'menu-item-active' : 'menu-item-inactive')}
                >
                  {t(child.key)}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}
