import type { ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';

export type ListTab = {
  key: string;
  label: string;
  /** Total for the current search and filters; left out when the list failed to load. */
  count?: number;
  href: string;
  /** Amber count: something to do ("À compléter"). */
  attention?: boolean;
};

/**
 * Tabs of a list with their totals (docs/design/ui-redesign): links, so each tab has its own URL. The
 * current one has `aria-current="page"` and is marked by an underline, not by colour alone.
 */
export function ListTabs({
  label,
  tabs,
  current,
}: {
  label: string;
  tabs: ListTab[];
  current: string;
}) {
  return (
    <nav
      aria-label={label}
      className="overflow-x-auto border-b border-gray-200 px-1.5 sm:px-3 dark:border-gray-800"
    >
      <ul className="flex sm:gap-1">
        {tabs.map((tab) => (
          <li key={tab.key}>
            <Link
              href={tab.href}
              prefetch={false}
              scroll={false}
              aria-current={tab.key === current ? 'page' : undefined}
              data-testid={`tab-${tab.key}`}
              className={cn(
                'inline-flex min-h-11.5 items-center gap-1.5 border-b-2 px-2 text-sm font-medium whitespace-nowrap outline-none focus-visible:shadow-focus-ring sm:px-2.5',
                tab.key === current
                  ? 'border-brand-500 text-brand-600 dark:text-brand-400'
                  : 'border-transparent text-gray-600 hover:border-gray-300 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200',
              )}
            >
              {tab.label}
              {tab.count !== undefined && (
                <span
                  data-testid={`tab-${tab.key}-count`}
                  className={cn(
                    'rounded-md px-1.5 text-xs leading-5 tabular-nums',
                    tab.attention && tab.count > 0
                      ? 'bg-amber-50 text-amber-900 dark:bg-amber-500/15 dark:text-amber-300'
                      : 'bg-gray-100 text-gray-700 dark:bg-white/10 dark:text-gray-300',
                  )}
                >
                  {tab.count}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** One card holding a list's tabs, filters and rows; the table keeps its frame, set in from the edge. */
export function ListCard({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <section
      data-testid={testId}
      className="min-w-0 overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/3 [&_[data-slot=table-container]]:mx-3 [&_[data-slot=table-container]]:my-3 [&_[data-slot=table-container]]:w-auto sm:[&_[data-slot=table-container]]:mx-5 sm:[&_[data-slot=table-container]]:my-4"
    >
      {children}
    </section>
  );
}
