'use client';

import { usePathname } from '@/i18n/navigation';
import { NavTabs } from './NavTabs';

export type SubNavItem = { href: string; label: string; testId: string; exact?: boolean };

/** Tabs of the Settings pages: the current one follows the URL. */
export function SubNav({ label, items }: { label: string; items: SubNavItem[] }) {
  const pathname = usePathname();
  return (
    <NavTabs
      label={label}
      tabs={items.map(({ href, label, testId, exact }) => ({
        href,
        label,
        testId,
        current: pathname === href || (!exact && pathname.startsWith(`${href}/`)),
      }))}
    />
  );
}
