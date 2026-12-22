/**
 * Collapsed state of the desktop sidebar. A cookie (not localStorage), so the server renders the
 * right width at once. It holds a display preference only: no personal data.
 */
export const SIDEBAR_COOKIE = 'myschool_sidebar';
const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

export function isSidebarCollapsed(cookieValue: string | undefined): boolean {
  return cookieValue === 'collapsed';
}

/** Client only. */
export function rememberSidebar(collapsed: boolean): void {
  document.cookie = `${SIDEBAR_COOKIE}=${collapsed ? 'collapsed' : 'expanded'}; path=/; max-age=${ONE_YEAR_SECONDS}; samesite=lax`;
}
