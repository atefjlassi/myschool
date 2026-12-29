/** Closing a toast above a window is not a click outside the window: it must stay open (IMP-006). */
export const isOnToast = (event: Event) =>
  event.target instanceof Element && event.target.closest('[data-sonner-toaster]') !== null;
