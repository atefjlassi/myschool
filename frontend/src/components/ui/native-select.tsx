import * as React from 'react';
import { cn } from '@/lib/utils';

/** Native `<select>` styled like `Input` (works without JavaScript, e.g. in GET filter forms). */
function NativeSelect({ className, ...props }: React.ComponentProps<'select'>) {
  return (
    <select
      data-slot="native-select"
      className={cn(
        // Matches ui/input (TailAdmin). The forms plugin draws the arrow on the right: mirror it in RTL.
        'h-11 w-full min-w-0 rounded-[10px] border border-gray-300 bg-white ps-4 pe-10 text-base text-gray-800 shadow-theme-xs outline-hidden md:text-sm',
        'rtl:bg-[position:left_0.75rem_center]',
        'focus:border-brand-300 focus:ring-3 focus:ring-brand-500/20',
        'disabled:cursor-not-allowed disabled:border-gray-200 disabled:bg-gray-100/50 disabled:text-gray-400',
        'aria-invalid:border-red-500 aria-invalid:ring-3 aria-invalid:ring-red-500/20',
        'dark:border-gray-700 dark:bg-gray-900 dark:text-white/90',
        className,
      )}
      {...props}
    />
  );
}

export { NativeSelect };
