import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/** Top of a page: the title block, then the actions (under it on a phone). */
export function PageHeader({ className, ...props }: ComponentProps<'header'>) {
  return (
    <header
      data-slot="page-header"
      className={cn('flex flex-wrap items-center justify-between gap-3', className)}
      {...props}
    />
  );
}
