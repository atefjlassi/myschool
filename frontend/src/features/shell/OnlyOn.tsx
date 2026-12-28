'use client';

import type { ReactNode } from 'react';
import { usePathname } from '@/i18n/navigation';

/** For the layout, which does not know the page: shows `children` on one path only. */
export function OnlyOn({ path, children }: { path: string; children: ReactNode }) {
  return usePathname() === path ? children : null;
}
