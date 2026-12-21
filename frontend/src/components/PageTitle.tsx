'use client';

import { type ReactNode, useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';

/**
 * Page `<h1 tabIndex={-1}>` that takes focus when `focusKey` is set or changes (F-102 design §6:
 * after archive, restore, move, establishment change or delete, focus goes to the `<h1>` while
 * the green status is announced). `focusKey` must change for each action (e.g. done + version).
 */
export function PageTitle({
  focusKey,
  className,
  testId,
  children,
}: {
  focusKey?: string | null;
  className?: string;
  testId?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusKey) ref.current?.focus();
  }, [focusKey]);
  return (
    <h1
      ref={ref}
      tabIndex={-1}
      data-testid={testId}
      className={cn(
        'text-title-sm font-semibold text-gray-800 outline-none dark:text-white/90',
        className,
      )}
    >
      {children}
    </h1>
  );
}
