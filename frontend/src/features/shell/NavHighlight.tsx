'use client';

import { type ReactNode, useLayoutEffect, useRef } from 'react';
import { usePathname } from '@/i18n/navigation';

/**
 * One highlight for the whole menu, which slides to the page that opens. Until it is placed
 * (`data-placed`), each current item keeps its own background.
 */
export function NavHighlight({ children }: { children: ReactNode }) {
  const menu = useRef<HTMLDivElement>(null);
  const highlight = useRef<HTMLSpanElement>(null);
  const pathname = usePathname();
  useLayoutEffect(() => {
    const box = menu.current;
    const bar = highlight.current;
    if (!box || !bar) return;
    const place = () => {
      const item = box.querySelector('[data-active]');
      if (!item) {
        bar.hidden = true;
        return;
      }
      const { top, height } = item.getBoundingClientRect();
      bar.style.height = `${height}px`;
      bar.style.transform = `translateY(${top - box.getBoundingClientRect().top}px)`;
      // Shown last: showing it before it has its size would play the slide on the first page.
      bar.hidden = false;
      box.dataset.placed = '';
    };
    place();
    const resized = new ResizeObserver(place);
    resized.observe(box);
    return () => resized.disconnect();
  }, [pathname]);
  return (
    <div ref={menu} className="group/nav relative">
      <span
        ref={highlight}
        aria-hidden
        hidden
        data-testid="nav-highlight"
        className="absolute inset-x-0 top-0 rounded-lg bg-sidebar-accent transition-[transform,height] duration-260 ease-[cubic-bezier(0.3,0,0.1,1)]"
      />
      {children}
    </div>
  );
}
