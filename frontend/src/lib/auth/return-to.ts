import 'server-only';
import type { Locale } from '@/i18n/routing';

/**
 * Accepts only same-origin relative paths (no open redirect, ADR-0008 §4): must start with a
 * single "/", no "//", no backslash, no control characters, no scheme. Returns `null` otherwise.
 * `/auth/*` targets are refused so login can never loop back into itself.
 */
export function safeReturnTo(value: string | null | undefined): string | null {
  if (!value || value.length > 2048) return null;
  if (!value.startsWith('/') || value.startsWith('//')) return null;
  if (value.includes('\\')) return null;
  if (/[\u0000-\u001f\u007f]/.test(value)) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    return null;
  }
  if (decoded.startsWith('//') || decoded.includes('\\')) return null;
  // Resolve against a fixed origin: anything that escapes it is not relative.
  const base = 'http://return-to.invalid';
  const url = new URL(value, base);
  if (url.origin !== base) return null;
  if (url.pathname === '/auth' || url.pathname.startsWith('/auth/')) return null;
  return url.pathname + url.search + url.hash;
}

/** Request header set by proxy.ts with the current path + search (used for `returnTo`). */
export const PATH_HEADER = 'x-myschool-path';

export function loginPath(returnTo: string | null): string {
  const safe = safeReturnTo(returnTo);
  return safe ? `/auth/login?returnTo=${encodeURIComponent(safe)}` : '/auth/login';
}

/**
 * F-007 §4: replaces the leading locale segment of a `returnTo` already accepted by
 * `safeReturnTo` (`/fr/students?x=1#a` → `/ar/students?x=1#a`, `/fr` → `/ar`). A path without a
 * locale segment comes back unchanged. The result goes through `safeReturnTo` again; if that
 * refuses it, the original value is returned (no new redirect source, ADR-0008 §4).
 */
export function withLocale(returnTo: string, locale: Locale): string {
  const swapped = returnTo.replace(/^\/(?:fr|ar)(?=[/?#]|$)/, `/${locale}`);
  return safeReturnTo(swapped) ?? returnTo;
}

/** Platform console paths (`/fr/platform…`): French only (F-004 §10), never locale-swapped. */
export function isPlatformPath(path: string): boolean {
  return /^\/[a-z]{2}\/platform(?:[/?#]|$)/.test(path);
}
