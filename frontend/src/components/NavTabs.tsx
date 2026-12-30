'use client';

import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';

export type NavTab = {
  href: string;
  label: ReactNode;
  testId: string;
  current: boolean;
  count?: number;
  /** The count is something to do. */
  attention?: boolean;
};

/** Underlined tab: a link (`aria-current`) or a button (`aria-pressed`). */
export const tabClass =
  'relative flex h-10 items-center gap-1.5 rounded-md px-0.5 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors outline-none after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-primary after:opacity-0 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset aria-[current=page]:text-foreground aria-pressed:text-foreground aria-[current=page]:after:opacity-100 aria-pressed:after:opacity-100 max-md:h-11';

/** On a phone the row scrolls sideways: the current tab may start out of view. */
function reveal(link: HTMLAnchorElement | null) {
  const row = link?.closest('nav');
  if (!link || !row) return;
  const tab = link.getBoundingClientRect();
  const view = row.getBoundingClientRect();
  if (tab.left < view.left) row.scrollLeft += tab.left - view.left;
  else if (tab.right > view.right) row.scrollLeft += tab.right - view.right;
}

/**
 * Tabs that are links (each has its own URL), with the look of the shadcn/ui "line" tabs. The current
 * one has `aria-current="page"` and an underline, so it does not depend on colour.
 */
export function NavTabs({
  label,
  tabs,
  scroll,
  prefetch,
  className,
}: {
  label: string;
  tabs: NavTab[];
  scroll?: boolean;
  prefetch?: boolean;
  className?: string;
}) {
  return (
    <nav aria-label={label} className={cn('overflow-x-auto border-b', className)}>
      <ul className="flex gap-5">
        {tabs.map((tab) => (
          <li key={tab.href}>
            <Link
              ref={tab.current ? reveal : undefined}
              href={tab.href}
              scroll={scroll}
              prefetch={prefetch}
              aria-current={tab.current ? 'page' : undefined}
              data-testid={tab.testId}
              className={tabClass}
            >
              {tab.label}
              {tab.count !== undefined && (
                <Badge
                  variant={tab.attention && tab.count > 0 ? 'warning' : 'ghost'}
                  className={cn('tabular-nums', !(tab.attention && tab.count > 0) && 'px-0')}
                  data-testid={`${tab.testId}-count`}
                >
                  {tab.count}
                </Badge>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
