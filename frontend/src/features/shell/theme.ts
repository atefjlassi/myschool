/**
 * Light or dark, chosen in the user menu. A cookie, so the server renders the right colours at once.
 * It holds a display preference only: no personal data.
 */
export const THEME_COOKIE = 'myschool_theme';
export type Theme = 'light' | 'dark';
const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

export function themeFrom(cookieValue: string | undefined): Theme {
  return cookieValue === 'dark' ? 'dark' : 'light';
}

/** Client only. */
export function currentTheme(): Theme {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

/** Client only. */
export function applyTheme(theme: Theme): void {
  document.documentElement.classList.toggle('dark', theme === 'dark');
  document.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=${ONE_YEAR_SECONDS}; samesite=lax`;
}
