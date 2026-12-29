'use client';

import { Toaster as Sonner } from 'sonner';

/** Place of the toasts (IMP-006): under the header at the end side; full width on a phone. */
export function Toaster({ dir, label }: { dir: 'ltr' | 'rtl'; label: string }) {
  return (
    <Sonner
      dir={dir}
      position={dir === 'rtl' ? 'top-left' : 'top-right'}
      containerAriaLabel={label}
      visibleToasts={3}
      expand
      gap={10}
      offset={{ top: 64, left: 16, right: 16 }}
      mobileOffset={{ top: 64, left: 12, right: 12 }}
      style={{ '--width': '25rem' } as React.CSSProperties}
    />
  );
}
