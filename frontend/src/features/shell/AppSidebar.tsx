import { useTranslations } from 'next-intl';
import { NavList } from './NavList';
import type { NavItem } from './nav-items';

/** Desktop sidebar (≥ 768 px). Below that, MobileNav shows the same items in a Sheet. */
export function AppSidebar({ items }: { items: NavItem[] }) {
  const t = useTranslations('shell');
  return (
    <aside
      data-testid="app-sidebar"
      className="hidden w-60 shrink-0 border-e bg-sidebar p-3 text-sidebar-foreground md:block"
    >
      <nav aria-label={t('navigation')}>
        <NavList items={items} />
      </nav>
    </aside>
  );
}
