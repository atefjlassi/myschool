import { cn } from '@/lib/utils';
import * as React from 'react';

/**
 * TailAdmin-styled checkbox (ADR-0012 §5, F-101). A native `<input type="checkbox">`: labelled by
 * a wrapping or `htmlFor` label, submitted with forms, platform keyboard and screen-reader
 * behaviour. Brand colour when checked; red ring with `aria-invalid`.
 */
function Checkbox({ className, ...props }: Omit<React.ComponentProps<'input'>, 'type'>) {
  return (
    <input
      type="checkbox"
      data-slot="checkbox"
      className={cn(
        'size-4.5 shrink-0 cursor-pointer rounded-md border-gray-300 text-brand-500 shadow-theme-xs focus:ring-3 focus:ring-brand-500/20 focus:ring-offset-0 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-red-500 aria-invalid:ring-3 aria-invalid:ring-red-500/20 dark:border-gray-700 dark:bg-gray-900',
        className,
      )}
      {...props}
    />
  );
}

export { Checkbox };
