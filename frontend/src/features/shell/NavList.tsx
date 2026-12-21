'use client';

import { useTranslations } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { isNavItemActive, type NavItem } from './nav-items';

/**
 * Navigation entries; placeholders are shown disabled until their feature ships. The item of the
 * current section gets `aria-current="page"` and the TailAdmin active style (sidebar and sheet).
 */
export function NavList({ items, onNavigate }: { items: NavItem[]; onNavigate?: () => void }) {
  const t = useTranslations();
  const pathname = usePathname();
  return (
    <ul className="flex flex-col gap-1">
      {items.map((item) => (
        <li key={item.key}>
          {item.placeholder ? (
            <span
              aria-disabled="true"
              data-testid={`nav-${item.key}`}
              className="flex items-center justify-between gap-2 rounded-md px-3 py-2 text-sm text-muted-foreground"
            >
              {t(`nav.${item.key}`)}
              <span className="rounded bg-muted px-1.5 py-0.5 text-xs">{t('shell.soon')}</span>
            </span>
          ) : (
            <Link
              href={item.href}
              onClick={onNavigate}
              data-testid={`nav-${item.key}`}
              aria-current={isNavItemActive(item.href, pathname) ? 'page' : undefined}
              className={cn(
                'menu-item',
                isNavItemActive(item.href, pathname) ? 'menu-item-active' : 'menu-item-inactive',
              )}
            >
              {t(`nav.${item.key}`)}
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}
