'use client';

import { DirectionProvider as BaseDirectionProvider } from '@base-ui/react/direction-provider';
import type { ReactNode } from 'react';

/** Base UI primitives (menus, sheet, dialog) follow the document direction (ADR-0012). */
export function DirectionProvider({ dir, children }: { dir: 'ltr' | 'rtl'; children: ReactNode }) {
  return <BaseDirectionProvider direction={dir}>{children}</BaseDirectionProvider>;
}
