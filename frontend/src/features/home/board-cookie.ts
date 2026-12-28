/** Day the chalk last wrote itself in this browser. A display preference: no personal data. */
export const BOARD_COOKIE = 'myschool_board';
const ONE_DAY_SECONDS = 60 * 60 * 24;

/** Client only. */
export function boardSeen(today: string): boolean {
  return document.cookie.split('; ').includes(`${BOARD_COOKIE}=${today}`);
}

/** Client only. */
export function rememberBoard(today: string): void {
  document.cookie = `${BOARD_COOKIE}=${today}; path=/; max-age=${ONE_DAY_SECONDS}; samesite=lax`;
}
