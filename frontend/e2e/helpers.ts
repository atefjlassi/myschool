import { expect, type Page } from '@playwright/test';

export const STUB = 'http://localhost:4010';
export const ORG_A = '0193b1c2-7a00-7000-8000-00000000000a';
export const ORG_B = '0193b1c2-7a00-7000-8000-00000000000b';

/** Calls a stub control route (`/__stub/...`). */
export async function stub(path: string, body?: unknown): Promise<unknown> {
  const res = await fetch(`${STUB}${path}`, {
    method: body === undefined && path.endsWith('stats') ? 'GET' : 'POST',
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
