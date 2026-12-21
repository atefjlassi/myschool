'use client';

import type { ReactNode } from 'react';
import { TableRow } from '@/components/ui/table';
import { useRouter } from '@/i18n/navigation';

/**
 * A list row that opens `href` on click (mouse convenience, design §3.1). The name inside is the
 * real link for keyboard and screen readers; clicks on links and buttons keep their own target.
 */
export function ClickableRow({
  href,
  children,
  testId,
}: {
  href: string;
  children: ReactNode;
  testId?: string;
}) {
  const router = useRouter();
  return (
    <TableRow
      data-testid={testId}
      className="cursor-pointer"
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('a,button')) return;
        router.push(href);
      }}
    >
      {children}
    </TableRow>
  );
}
