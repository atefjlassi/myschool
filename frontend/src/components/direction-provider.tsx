'use client';

import { Direction } from 'radix-ui';
import type { ReactNode } from 'react';

/** Radix primitives (menus, sheet) follow the document direction (ADR-0007 §5). */
export function DirectionProvider({ dir, children }: { dir: 'ltr' | 'rtl'; children: ReactNode }) {
  return <Direction.Provider dir={dir}>{children}</Direction.Provider>;
}
