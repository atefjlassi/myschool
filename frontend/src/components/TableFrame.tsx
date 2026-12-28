import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/** Border around a `Table` that is not already alone in a card. */
export function TableFrame({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('overflow-hidden rounded-lg border', className)} {...props} />;
}
