/**
 * Page-title type scale (ADR-0012 `text-heading-six`: 24/32px semibold), shared by `PageTitle` and
 * the server-rendered `<h1>`s that need no focus handling. Kept out of the `'use client'` module so
 * Server Components get the string, not a client reference.
 */
export const pageTitleClass = 'text-heading-six font-semibold text-gray-800 dark:text-white/90';
