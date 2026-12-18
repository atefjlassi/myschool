'use client';

import { Link, usePathname } from '@/i18n/navigation';
import { cn } from '@/lib/utils';

export type SubNavItem = { href: string; label: string; testId: string; exact?: boolean };

/** Tabs of the Settings pages (links; the current one gets `aria-current="page"`). */
export function SubNav({ label, items }: { label: string; items: SubNavItem[] }) {
  const pathname = usePathname();
  return (
    <nav
      aria-label={label}
      className="overflow-x-auto border-b border-gray-200 dark:border-gray-800"
    >
      <ul className="flex gap-1">
        {items.map((item) => {
          const current = item.exact
            ? pathname === item.href
            : pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={current ? 'page' : undefined}
                data-testid={item.testId}
                className={cn(
                  '-mb-px block border-b-2 px-3 py-2 text-sm whitespace-nowrap',
                  current
                    ? 'border-brand-500 font-medium text-brand-600 dark:text-brand-400'
                    : 'border-transparent text-gray-600 hover:text-gray-800 dark:text-gray-400',
                )}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
