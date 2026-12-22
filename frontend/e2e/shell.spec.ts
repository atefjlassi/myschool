import { expect, test } from '@playwright/test';
import { login, openUserMenu, stub, switchLanguage } from './helpers';

test.beforeEach(async () => {
  await stub('/__stub/reset', {});
});

test('AC-21/22: French shell — organization, roles, navigation, backend version', async ({
  page,
}) => {
  await login(page, 'owner.a@myschool.local');

  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(page.getByTestId('home-welcome')).toHaveText('Bienvenue Sami Trabelsi');
  await expect(page.getByTestId('header-organization')).toHaveText('École Les Oliviers');
  await expect(page.getByTestId('home-roles')).toHaveText('Promoteur');
  await expect(page.getByTestId('tenant-switcher')).toHaveCount(0); // 1 organization
  await expect(page.getByTestId('app-sidebar')).toBeVisible();
  await expect(page.getByTestId('app-sidebar').getByTestId('nav-students')).toBeVisible();
  // Features that are not built are not announced in the menu.
  await expect(page.getByTestId('nav-payments')).toHaveCount(0);
  await expect(page.getByTestId('system-version')).toHaveText('9.9.9-e2e');

  await openUserMenu(page);
  await expect(page.getByTestId('user-menu-roles')).toHaveText('Promoteur');
});

test('the sidebar collapses to icons and stays collapsed after a reload', async ({ page }) => {
  await login(page, 'owner.a@myschool.local');
  const sidebar = page.getByTestId('app-sidebar');
  await expect(sidebar).toHaveCSS('width', '264px');
  await page.getByTestId('sidebar-toggle').click();
  await expect(sidebar).toHaveCSS('width', '72px');

  await page.reload();
  await expect(sidebar).toHaveCSS('width', '72px');
  await sidebar.getByRole('link', { name: 'Élèves' }).click();
  await expect(page).toHaveURL('/fr/students');
  await page.getByTestId('sidebar-toggle').click();
  await expect(sidebar).toHaveCSS('width', '264px');
});

test('AC-20: switching to Arabic renders RTL with the Arabic font and is remembered', async ({
  page,
  context,
}) => {
  await login(page, 'owner.a@myschool.local');

  await switchLanguage(page, '/ar');

  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(page.getByTestId('home-welcome')).toHaveText('مرحبا Sami Trabelsi');
  await expect(page.getByTestId('header-organization')).toHaveText('مدرسة الزياتين');
  await expect(page.getByTestId('home-roles')).toHaveText('الباعث');
  const fontFamily = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
  expect(fontFamily.toLowerCase()).toContain('noto');
  await expect
    .poll(async () => (await context.cookies()).find((c) => c.name === 'NEXT_LOCALE')?.value)
    .toBe('ar');

  // "/" follows the remembered locale.
  await page.goto('/');
  await expect(page).toHaveURL('/ar');
});

test('AC-20: a user whose preferred locale is Arabic lands in /ar after login', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByTestId('ui-locales')).toHaveText('fr');
  await page.getByRole('button', { name: 'secretary.b@myschool.local', exact: true }).click();

  await expect(page).toHaveURL('/ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByTestId('header-organization')).toHaveText('مدرسة الأمل');
  await expect(page.getByTestId('home-roles')).toHaveText('الكاتب');
});

test.describe('375 px (AC-21)', () => {
  test.use({ viewport: { width: 375, height: 740 } });

  test('sidebar collapses into a sheet opening from the start side (RTL)', async ({ page }) => {
    await login(page, 'teacher.a@myschool.local', '/ar');

    await expect(page.getByTestId('app-sidebar')).toBeHidden();
    const trigger = page.getByTestId('mobile-nav-trigger');
    await expect(trigger).toBeVisible();
    await expect(trigger).toHaveAccessibleName('فتح القائمة');
    // Nothing overflows horizontally.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      375,
    );

    await trigger.click();
    const sheet = page.getByTestId('mobile-nav');
    await expect(sheet).toBeVisible();
    await expect(sheet.getByTestId('nav-home')).toBeVisible();
    await expect(sheet.getByTestId('nav-students')).toHaveCount(0); // teacher
    // RTL: inline start is the right edge.
    await expect
      .poll(async () => {
        const box = await sheet.boundingBox();
        return box ? Math.round(box.x + box.width) : 0;
      })
      .toBe(375);

    await sheet.getByRole('button', { name: 'إغلاق القائمة' }).click();
    await expect(sheet).toBeHidden();
  });
});
