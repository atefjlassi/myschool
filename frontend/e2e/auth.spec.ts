import { expect, test } from '@playwright/test';
import { login, signInOnStub, stats, stub } from './helpers';

test.beforeEach(async () => {
  await stub('/__stub/reset', {});
});

test('AC-15: a deep link without session goes to login, then back to the same page', async ({
  page,
}) => {
  await page.goto('/fr/students?page=2');
  await expect(page).toHaveURL(/localhost:4010\/realms\/myschool\/protocol\/openid-connect\/auth/);
  await expect(page.getByTestId('ui-locales')).toHaveText('fr');

  await signInOnStub(page, 'owner.a@myschool.local');

  await expect(page).toHaveURL('/fr/students?page=2');
  // Placeholder module: translated not-found page inside the authenticated area.
  await expect(page.getByTestId('not-found-page')).toContainText('Page introuvable');
});

test('AC-16: session is an HttpOnly __Host- cookie; no token in HTML, JS or web storage', async ({
  page,
  context,
}) => {
  const scripts: string[] = [];
  page.on('response', async (res) => {
    if (res.request().resourceType() === 'script') scripts.push(await res.text().catch(() => ''));
  });
  await login(page, 'owner.a@myschool.local');
  const { lastAccessToken, lastRefreshToken } = await stats();
  expect(lastAccessToken).toBeTruthy();

  const html = await page.content();
  for (const secret of [lastAccessToken!, lastRefreshToken!]) {
    expect(html).not.toContain(secret);
    for (const js of scripts) expect(js).not.toContain(secret);
  }
  // Reload to inspect the server-rendered HTML and the RSC payload too.
  const reloaded = await page.request.get('/fr');
  expect(await reloaded.text()).not.toContain(lastAccessToken!);
  expect(reloaded.headers()['cache-control']).toBe('private, no-store');

  const storage = await page.evaluate(() => ({
    local: localStorage.length,
    session: sessionStorage.length,
    cookie: document.cookie,
  }));
  expect(storage.local).toBe(0);
  expect(storage.session).toBe(0);
  expect(storage.cookie).not.toContain('myschool_session');

  const sessionCookies = (await context.cookies()).filter((c) =>
    c.name.startsWith('__Host-myschool_session'),
  );
  expect(sessionCookies.length).toBeGreaterThan(0);
  for (const c of sessionCookies) {
    expect(c).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax', path: '/' });
  }
  expect((await context.cookies()).some((c) => c.name === '__Host-myschool_auth')).toBe(false);
});

test('AC-17: short access tokens are refreshed transparently; a revoked refresh token → login', async ({
  page,
}) => {
  await stub('/__stub/config', { accessTokenTtl: 10 });
  await login(page, 'owner.a@myschool.local');
  const before = (await stats()).refreshGrants;

  await page.reload();
  await expect(page.getByTestId('home-welcome')).toHaveText('Bienvenue Sami Trabelsi');
  expect((await stats()).refreshGrants).toBeGreaterThan(before);

  await stub('/__stub/revoke-refresh', {});
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Stub Keycloak login' })).toBeVisible();
});

test('AC-18: logout ends the app and IdP sessions; Back shows no protected data', async ({
  page,
  context,
}) => {
  await login(page, 'owner.a@myschool.local');
  await expect(page.getByTestId('home-welcome')).toBeVisible();

  await page.getByTestId('user-menu').click();
  await page.getByTestId('logout').click();

  await expect(page.getByRole('heading', { name: 'Stub Keycloak login' })).toBeVisible();
  const { lastLogout, logouts } = await stats();
  expect(logouts).toBe(1);
  expect(lastLogout).toEqual({
    idTokenHint: true,
    postLogoutRedirectUri: 'http://localhost:3100/',
  });
  expect(
    (await context.cookies()).filter((c) => c.name.startsWith('__Host-myschool_session')),
  ).toEqual([]);

  await page.goBack();
  await expect(page.getByTestId('home-welcome')).toHaveCount(0);
  await page.goBack();
  await expect(page.getByTestId('home-welcome')).toHaveCount(0);
});

test('logout is POST-only and rejects cross-origin requests', async ({ request }) => {
  expect((await request.get('/auth/logout', { maxRedirects: 0 })).status()).toBe(405);
  const cross = await request.post('/auth/logout', {
    headers: { Origin: 'https://evil.example' },
    maxRedirects: 0,
  });
  expect(cross.status()).toBe(403);
});
