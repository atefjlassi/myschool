import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/** Top of a page: the title block, then the actions (under it on a phone). */
export function PageHeader({ className, ...props }: ComponentProps<'header'>) {
  return (
    <header
      data-slot="page-header"
      className={cn('flex flex-wrap items-end justify-between gap-x-6 gap-y-4', className)}
      {...props}
    />
  );
}
