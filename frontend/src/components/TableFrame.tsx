import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/** The first and last cells are in line with the title above the table. */
export const flushTableClass = '[&_:is(th,td):first-child]:ps-0 [&_:is(th,td):last-child]:pe-0';

/** Around a `Table` on a page: it runs from edge to edge, without a box. */
export function TableFrame({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('min-w-0', flushTableClass, className)} {...props} />;
}
