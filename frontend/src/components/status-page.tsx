import type { ReactNode } from 'react';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/components/ui/empty';
import { pageTitleClass } from './page-title-class';

/** Full-page message (forbidden, not found, errors): centred, mobile-friendly. */
export function StatusPage({
  title,
  description,
  testId,
  children,
}: {
  title: string;
  description: string;
  testId: string;
  children?: ReactNode;
}) {
  return (
    <main data-testid={testId} className="flex min-h-[60vh] flex-col px-4 py-12">
      <Empty>
        <EmptyHeader className="max-w-md">
          <EmptyTitle>
            <h1 className={pageTitleClass}>{title}</h1>
          </EmptyTitle>
          <EmptyDescription>{description}</EmptyDescription>
        </EmptyHeader>
        {children && (
          <EmptyContent className="max-w-md flex-row flex-wrap justify-center">
            {children}
          </EmptyContent>
        )}
      </Empty>
    </main>
  );
}
