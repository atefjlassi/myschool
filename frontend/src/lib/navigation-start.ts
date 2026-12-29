import type { RouterTransitionType } from 'next';

const EVENT = 'app:navigation-start';

type NavigationStart = { url: string; type: RouterTransitionType };

/** Called by Next at the start of every client navigation: link, `router.push`/`replace`, Back. */
export function announceNavigationStart(url: string, type: RouterTransitionType) {
  window.dispatchEvent(new CustomEvent<NavigationStart>(EVENT, { detail: { url, type } }));
}

/**
 * Tells when a navigation starts. The page on screen stays mounted until the next one is ready, so
 * unmounting comes too late to cancel its pending work. Returns the unsubscribe function.
 */
export function onNavigationStart(listener: (start: NavigationStart) => void) {
  const handle = (e: Event) => listener((e as CustomEvent<NavigationStart>).detail);
  window.addEventListener(EVENT, handle);
  return () => window.removeEventListener(EVENT, handle);
}
