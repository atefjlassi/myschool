import { expect, type Page, test } from '@playwright/test';
import { APP_URL, DEV_PASSWORD as PASSWORD, KEYCLOAK } from './helpers';

// AC-25 against the real stack. Dev users and password from the README (local development only).

async function keycloakLogin(page: Page, username: string) {
  await expect(page).toHaveURL(KEYCLOAK);
  await page.locator('#username').fill(username);
  await page.locator('#password').fill(PASSWORD);
  await page.locator('#kc-login').click();
  await expect(page.getByTestId('header-organization')).toBeVisible();
  // `next dev` compiles and hydrates lazily: let the client components become interactive.
  await page.waitForLoadState('networkidle');
}

test('owner A: login → org A; Arabic → RTL; logout → Keycloak login (+ Arabic login page check)', async ({
  page,
  context,
}, testInfo) => {
  await page.goto('/fr');
  await keycloakLogin(page, 'owner.a@myschool.local');

  await expect(page.getByTestId('header-organization')).toHaveText('École Les Oliviers');
  await expect(page.getByTestId('home-roles')).toHaveText('Promoteur');
  await expect(page.getByTestId('system-name')).toHaveText(/myschool/);

  await page.getByTestId('language-switcher').click();
  await expect(page).toHaveURL(/\/ar$/);
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByTestId('header-organization')).toHaveText('مدرسة الزياتين');
  await expect(page.getByTestId('home-welcome')).toContainText('مرحبا');

  // Back to French so the dev user's saved preference is unchanged by this test.
  await page.getByTestId('language-switcher').click();
  await expect(page).toHaveURL(/\/fr$/);

  await page.getByTestId('user-menu').click();
  await page.getByTestId('logout').click();
  await expect(page).toHaveURL(KEYCLOAK);
  await expect(page.locator('#username')).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId('home-welcome')).toHaveCount(0);

  // Keycloak login page in Arabic (ui_locales=ar from NEXT_LOCALE): completeness + RTL check.
  await context.addCookies([{ name: 'NEXT_LOCALE', value: 'ar', url: APP_URL }]);
  await page.goto('/ar');
  await expect(page).toHaveURL(KEYCLOAK);
  await expect(page.locator('#username')).toBeVisible();
  const shot = testInfo.outputPath('keycloak-login-ar.png');
  await page.screenshot({ path: shot, fullPage: true });
  await testInfo.attach('keycloak-login-ar', { path: shot, contentType: 'image/png' });
  // F-007 §6.2: the MySchool theme renders Arabic RTL (hard assertions since F-007).
  const html = page.locator('html');
  await expect(html).toHaveAttribute('lang', 'ar');
  await expect(html).toHaveAttribute('dir', 'rtl');
  console.log(
    `Keycloak AR login: lang=${await html.getAttribute('lang')} dir=${await html.getAttribute('dir')}`,
  );
  console.log(
    `Keycloak AR login text: ${(await page.locator('body').innerText()).replace(/\s+/g, ' ')}`,
  );
  console.log(`Screenshot: ${shot}`);
});

// F-006 AC-12: only family accounts span two organizations (ADR-0013); parent@ is PARENT @ A and @ B.
test('parent: switch tenant from the header → the other organization is shown, no logout', async ({
  page,
}) => {
  await page.goto('/fr');
  await keycloakLogin(page, 'parent@myschool.local');

  const orgs = ['École Les Oliviers', 'École El Amal'];
  const header = page.getByTestId('header-organization');
  const before = (await header.textContent())?.trim() ?? '';
  expect(orgs).toContain(before);
  const target = orgs.find((o) => o !== before)!;

  async function switchTo(name: string) {
    await page.waitForLoadState('networkidle');
    await page.getByTestId('tenant-switcher').click();
    await page.getByRole('menuitem', { name }).click();
    await expect(header).toHaveText(name);
    await expect(page.getByTestId('home-organization')).toHaveText(name);
    await expect(page.getByTestId('home-roles')).toHaveText('Parent');
  }

  await switchTo(target);
  await page.reload();
  await expect(header).toHaveText(target);

  // Restore the dev user's initial active tenant (org A) for the next run.
  if (target !== 'École Les Oliviers') await switchTo('École Les Oliviers');
});
