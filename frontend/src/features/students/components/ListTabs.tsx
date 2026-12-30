import type { ReactNode } from 'react';
import { NavTabs } from '@/components/NavTabs';
import { flushTableClass } from '@/components/TableFrame';
import { cn } from '@/lib/utils';

export type ListTab = {
  key: string;
  label: string;
  /** Total for the current search and filters; left out when the list failed to load. */
  count?: number;
  href: string;
  /** Something to do ("À compléter"). */
  attention?: boolean;
};

/** Tabs of a list with their totals, each with its own URL. */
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
    <NavTabs
      label={label}
      scroll={false}
      prefetch={false}
      tabs={tabs.map(({ key, ...tab }) => ({
        ...tab,
        testId: `tab-${key}`,
        current: key === current,
      }))}
    />
  );
}

/** Tabs, filters and rows of a list. The table runs from edge to edge, its text in line with the title. */
export function ListPanel({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <div data-testid={testId} className={cn('flex min-w-0 flex-col gap-5', flushTableClass)}>
      {children}
    </div>
  );
}
