'use client';

import { type ReactNode, useLayoutEffect, useRef } from 'react';
import { usePathname } from '@/i18n/navigation';
import { cn } from '@/lib/utils';

/**
 * One highlight for the whole menu, which slides to the page that opens: a tab joined to the page, or a block
 * in the phone panel. Until it is placed (`data-placed`), each current item keeps its own background.
 */
export function NavHighlight({ joined, children }: { joined: boolean; children: ReactNode }) {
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
      const { top, height, left, right } = item.getBoundingClientRect();
      const menuBox = box.getBoundingClientRect();
      const rtl = getComputedStyle(box).direction === 'rtl';
      bar.style.height = `${height}px`;
      bar.style.transform = `translateY(${top - menuBox.top}px)`;
      // The pages of a submenu start further in.
      bar.style.insetInlineStart = `${rtl ? menuBox.right - right : left - menuBox.left}px`;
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
      {/* Over the neighbours, so that their hover ground does not cut the curves; the current item is over it. */}
      <span
        ref={highlight}
        aria-hidden
        hidden
        data-testid="nav-highlight"
        className={cn(
          'pointer-events-none absolute inset-x-0 top-0 z-1 transition-[transform,height,inset-inline-start] duration-260 ease-[cubic-bezier(0.3,0,0.1,1)]',
          joined ? 'nav-tab' : 'rounded-xl bg-background',
        )}
      />
      {children}
    </div>
  );
}
