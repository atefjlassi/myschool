import type { ReactNode } from 'react';
import { NavTabs } from '@/components/NavTabs';
import { Card } from '@/components/ui/card';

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
      className="px-4"
      tabs={tabs.map(({ key, ...tab }) => ({
        ...tab,
        testId: `tab-${key}`,
        current: key === current,
      }))}
    />
  );
}

/** One card holding a list's tabs, filters and rows; the table runs from edge to edge. */
export function ListCard({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <Card
      data-testid={testId}
      className="min-w-0 gap-0 py-0 [&_:is(th,td):first-child]:ps-4 [&_:is(th,td):last-child]:pe-4"
    >
      {children}
    </Card>
  );
}
