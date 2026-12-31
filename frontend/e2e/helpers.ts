import { expect, type Locator, type Page } from '@playwright/test';

export const STUB = 'http://localhost:4010';
export const ORG_A = '0193b1c2-7a00-7000-8000-00000000000a';
export const ORG_B = '0193b1c2-7a00-7000-8000-00000000000b';
export const ORG_C = '0193b1c2-7a00-7000-8000-00000000000c';
export const DEV_INVITATION_TOKEN = 'dev-only-invitation-token-el-amal-owner-b00';

/** Calls a stub control route (`/__stub/...`). */
export async function stub(path: string, body?: unknown): Promise<unknown> {
  const res = await fetch(`${STUB}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  expect(res.ok, `${path} → ${res.status}`).toBe(true);
  return res.json();
}

export type StubStats = {
  refreshGrants: number;
  logouts: number;
  lastLogout: { idTokenHint: boolean; postLogoutRedirectUri: string } | null;
  lastAccessToken?: string;
  lastRefreshToken?: string;
};

export const stats = () => stub('/__stub/stats') as Promise<StubStats>;

/** On the stub's login page, signs in as `username`. */
export async function signInOnStub(page: Page, username: string) {
  await expect(page.getByRole('heading', { name: 'Stub Keycloak login' })).toBeVisible();
  await page.getByRole('button', { name: username, exact: true }).click();
}

/** Opens `path`, gets redirected to the stub login, signs in and waits for the shell. */
export async function login(page: Page, username: string, path = '/fr') {
  await page.goto(path);
  await signInOnStub(page, username);
  await expect(page.getByTestId('header-organization')).toBeVisible();
}

/** Seeds an invitation in a given state in the stub (F-004). */
export async function seedInvitation(input: {
  organizationId: string;
  email: string;
  language?: 'fr' | 'ar';
  state?: 'VALID' | 'EXPIRED' | 'ACCEPTED' | 'REVOKED';
  /** F-107: a staff invitation, sent by this user. */
  role?: 'OWNER' | 'DIRECTOR' | 'SECRETARY' | 'ACCOUNTANT' | 'TEACHER';
  establishmentId?: string | null;
  sentBy?: string;
}): Promise<string> {
  const { token } = (await stub('/__stub/invitations', input)) as { token: string };
  return token;
}

/**
 * Opens the user menu. Retries the click until the menu content is visible: a click that lands
 * before the header has hydrated does nothing (frontend/CLAUDE.md, "Avoid flaky e2e").
 */
export async function openUserMenu(page: Page) {
  await expect(async () => {
    await page.getByTestId('user-menu').click();
    await expect(page.getByTestId('logout')).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
}

/**
 * Clicks the language switcher until the page reaches `expectedPath`. A click that lands before
 * the header has hydrated does nothing; the switch toggles, so the URL is checked before each
 * new click (never clicks twice once the switch happened).
 */
export async function switchLanguage(page: Page, expectedPath: string) {
  const target = new URL(expectedPath, page.url()).toString();
  await expect(async () => {
    if (page.url() !== target) {
      await page.getByTestId('language-switcher').click();
    }
    await expect(page).toHaveURL(expectedPath, { timeout: 3_000 });
  }).toPass({ timeout: 20_000 });
}

/** The filters of a list are folded: opens them once the page has hydrated. */
export async function openFilters(page: Page) {
  const toggle = page.getByTestId('filters-toggle');
  await expect(toggle).toBeEnabled();
  if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
  await expect(page.getByTestId('filters-panel')).toBeVisible();
}

/**
 * Before axe: a button that has just become active is still fading from grey, and axe would measure the
 * contrast in the middle of the fade. Only what is visible: in a closed <details>, Chromium never settles
 * `finished`, and the test would wait until its time limit.
 */
export const animationsDone = (page: Page) =>
  page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => {
          const target = (a.effect as KeyframeEffect | null)?.target;
          return target?.checkVisibility() && a.effect?.getComputedTiming().endTime !== Infinity;
        })
        .map((a) => a.finished.catch(() => null)),
    ).then(() => undefined),
  );

/**
 * Before axe on a page. A success toast closes by itself after 4 s: its fade can start after
 * `animationsDone`, in the middle of the scan, and axe then reads a colour that is half gone. So the toasts
 * must have left first. A toast that stays (warning, error) makes this fail: close it before the scan.
 */
export async function settled(page: Page) {
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 15_000 });
  await animationsDone(page);
}

/** Opens a list and picks a choice: by value, by its text, or by its place in the list. */
export async function choose(
  list: Locator,
  choice: string | { label: string | RegExp } | { index: number },
) {
  await expect(list).toBeEnabled();
  await list.click();
  // The choices of a list opened before stay in the page: only those of this one.
  await expect(list).toHaveAttribute('aria-controls', /.+/);
  const open = list.page().locator(`[id="${await list.getAttribute('aria-controls')}"]`);
  const option =
    typeof choice === 'string'
      ? open.locator(`[data-value="${choice}"]`)
      : 'label' in choice
        ? open.getByRole('option', { name: choice.label, exact: true })
        : open.getByRole('option').nth(choice.index);
  await option.click();
  await expect(list).toHaveAttribute('aria-expanded', 'false');
}

export const expectChoice = (list: Locator, value: string) =>
  expect(list).toHaveAttribute('data-value', value);
