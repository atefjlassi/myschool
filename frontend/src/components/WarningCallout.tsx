import type { ReactNode } from 'react';
import { Notice } from './Notice';

/** Non-blocking warning (AC-2: AR names missing before documents are printed). */
export function WarningCallout({
  children,
  action,
  testId,
}: {
  children: ReactNode;
  action?: ReactNode;
  testId?: string;
}) {
  return (
    <Notice tone="warning" role="note" action={action} testId={testId}>
      {children}
    </Notice>
  );
}
