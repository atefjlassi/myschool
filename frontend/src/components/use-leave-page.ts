'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Leaving a page with typed amounts asks first (F-105 README, choice 13). Next.js has no hook for it,
 * so this catches every way out:
 * - a link, or a button marked `data-leaves-page` (language): the click is held, then replayed;
 * - Back: an extra history entry on the same page takes the first Back. One for the page, however
 *   often the form is emptied and typed again;
 * - closing the tab, reload, sign out: the browser asks with its own words.
 */
export function useLeavePage(dirty: boolean) {
  const [asking, setAsking] = useState(false);
  const goOn = useRef<(() => void) | null>(null);
  const free = useRef(false);
  /** The extra history entry is there. */
  const guarded = useRef(false);
  const typed = useRef(false);

  const guardBack = useCallback(() => {
    if (guarded.current) return;
    guarded.current = true;
    window.history.pushState(window.history.state, '');
  }, []);
  const hold = useCallback((next: () => void) => {
    goOn.current = next;
    setAsking(true);
  }, []);

  useEffect(() => {
    const onBack = () => {
      if (free.current || !guarded.current) return;
      guarded.current = false;
      // Nothing to lose any more: this Back only left the extra entry.
      if (!typed.current) return window.history.back();
      guardBack();
      hold(() => window.history.go(-2));
    };
    window.addEventListener('popstate', onBack);
    return () => window.removeEventListener('popstate', onBack);
  }, [guardBack, hold]);

  useEffect(() => {
    typed.current = dirty;
    if (!dirty) return;
    const onClick = (e: MouseEvent) => {
      if (free.current || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const way = (e.target as Element).closest<HTMLElement>('a[href], [data-leaves-page]');
      if (!way || way.getAttribute('target') === '_blank') return;
      e.preventDefault();
      e.stopPropagation();
      hold(() => way.click());
    };
    const onUnload = (e: BeforeUnloadEvent) => {
      if (!free.current) e.preventDefault();
    };
    guardBack();
    // On `window`, before the handlers of React and of the router.
    window.addEventListener('click', onClick, true);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.removeEventListener('click', onClick, true);
      window.removeEventListener('beforeunload', onUnload);
    };
  }, [dirty, guardBack, hold]);

  return {
    asking,
    stay: useCallback(() => setAsking(false), []),
    leave: useCallback(() => {
      free.current = true;
      setAsking(false);
      goOn.current?.();
    }, []),
    /** The payment is saved: nothing to lose any more. */
    release: useCallback(() => {
      free.current = true;
    }, []),
  };
}
