'use client';

import { DirectionProvider as BaseDirectionProvider } from '@base-ui/react/direction-provider';
import type { ReactNode } from 'react';

/** Base UI primitives (menus, sheet, dialog) follow the document direction. */
export function DirectionProvider({ dir, children }: { dir: 'ltr' | 'rtl'; children: ReactNode }) {
  return <BaseDirectionProvider direction={dir}>{children}</BaseDirectionProvider>;
}
