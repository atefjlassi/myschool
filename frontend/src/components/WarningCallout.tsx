import { TriangleAlertIcon } from 'lucide-react';
import type { ReactNode } from 'react';

/** Non-blocking warning (AC-2: AR names missing before documents are printed). */
export function WarningCallout({
  children,
  action,
  testId,
}: {
  children: ReactNode;
  /** Button at the end of the callout (below the text on a phone). */
  action?: ReactNode;
  testId?: string;
}) {
  return (
    <div
      role="note"
      data-testid={testId}
      className="flex flex-wrap items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
    >
      <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" />
      <div className="flex min-w-0 flex-1 basis-60 flex-col gap-1">{children}</div>
      {action && <div className="self-center">{action}</div>}
    </div>
  );
}
