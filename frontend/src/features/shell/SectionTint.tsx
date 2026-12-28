'use client';

import type { ReactNode } from 'react';
import { usePathname } from '@/i18n/navigation';
import { tint } from '@/lib/tint';
import { SECTION_HUES, sectionOf } from './section-hues';

/** Gives a page the colour of its section: the pencil line under its title. */
export function SectionTint({ children }: { children: ReactNode }) {
  const section = sectionOf(usePathname());
  return (
    <div className="contents" style={tint(SECTION_HUES[section])}>
      {children}
    </div>
  );
}
