import { expect, test } from '@playwright/test';
import { login, ORG_B, stub } from './helpers';

test.beforeEach(async () => {
  await stub('/__stub/reset', {});
});

// F-006 AC-12: a staff account belongs to one organization (ADR-0013); the switching account is
// the parent (PARENT @ A and @ B).
test('AC-23: parent switches from organization A to B without logging out', async ({ page }) => {
  await login(page, 'parent@myschool.local');
  await expect(page.getByTestId('header-organization')).toHaveText('École Les Oliviers');

  await page.getByTestId('tenant-switcher').click();
  await page.getByTestId(`tenant-option-${ORG_B}`).click();

  await expect(page.getByTestId('header-organization')).toHaveText('École El Amal');
  await expect(page.getByTestId('home-organization')).toHaveText('École El Amal');
  await expect(page.getByTestId('home-roles')).toHaveText('Parent');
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
  await login(laptop, 'parent@myschool.local');
  await login(phone, 'parent@myschool.local', '/ar');

  await laptop.getByTestId('tenant-switcher').click();
  await laptop.getByTestId(`tenant-option-${ORG_B}`).click();
  await expect(laptop.getByTestId('header-organization')).toHaveText('École El Amal');

  await phone.goto('/ar/students');
  await expect(phone).toHaveURL('/ar?tenantChanged=1');
  await expect(phone.getByTestId('tenant-changed-notice')).toContainText('مدرسة الأمل');
  await expect(phone.getByTestId('header-organization')).toHaveText('مدرسة الأمل');
});

test('F-006 AC-10/AC-12: a staff account (teacher.a) has one organization and no switcher', async ({
  page,
}) => {
  await login(page, 'teacher.a@myschool.local');
  await expect(page.getByTestId('header-organization')).toHaveText('École Les Oliviers');
  await expect(page.getByTestId('user-menu')).toContainText('Enseignant');
  await expect(page.getByTestId('tenant-switcher')).toHaveCount(0);
});
