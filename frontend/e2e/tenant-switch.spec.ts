import { expect, test } from '@playwright/test';
import { login, ORG_B, stub } from './helpers';

test.beforeEach(async () => {
  await stub('/__stub/reset', {});
});

test('AC-23: teacher switches from organization A to B without logging out', async ({ page }) => {
  await login(page, 'teacher@myschool.local');
  await expect(page.getByTestId('header-organization')).toHaveText('École Les Oliviers');

  await page.getByTestId('tenant-switcher').click();
  await page.getByTestId(`tenant-option-${ORG_B}`).click();

  await expect(page.getByTestId('header-organization')).toHaveText('École El Amal');
  await expect(page.getByTestId('home-organization')).toHaveText('École El Amal');
  await expect(page.getByTestId('home-roles')).toHaveText('Enseignant');
  await expect(page).toHaveURL('/fr');

  // Still the same session after a reload (new tenant persisted in the cookie).
  await page.reload();
  await expect(page.getByTestId('header-organization')).toHaveText('École El Amal');
});

test('§6: a switch in another session is detected at refresh and announced', async ({
  browser,
}) => {
  await stub('/__stub/config', { accessTokenTtl: 10 }); // every request refreshes
  const laptop = await browser.newPage();
  const phone = await browser.newPage({ storageState: undefined });
  await login(laptop, 'teacher@myschool.local');
  await login(phone, 'teacher@myschool.local', '/ar');

  await laptop.getByTestId('tenant-switcher').click();
  await laptop.getByTestId(`tenant-option-${ORG_B}`).click();
  await expect(laptop.getByTestId('header-organization')).toHaveText('École El Amal');

  await phone.goto('/ar/students');
  await expect(phone).toHaveURL('/ar?tenantChanged=1');
  await expect(phone.getByTestId('tenant-changed-notice')).toContainText('مدرسة الأمل');
  await expect(phone.getByTestId('header-organization')).toHaveText('مدرسة الأمل');
});
