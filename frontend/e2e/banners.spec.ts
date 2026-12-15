import { expect, test } from '@playwright/test';
import { login, ORG_A, ORG_B, stub } from './helpers';

// F-004 tenant shell banners (AC-8, AC-9, AC-11).
test.beforeEach(async () => {
  await stub('/__stub/reset', {});
});

test('AC-11: the owner sees the plan expiry banner (10 days left), fr and ar', async ({ page }) => {
  await login(page, 'owner.a@myschool.local');
  await expect(page.getByTestId('banner-plan-expiry')).toContainText('Votre abonnement expire le');
  await expect(page.getByTestId('banner-plan-expiry')).toContainText('dans 10 jours');
  await expect(page.getByTestId('banner-suspended')).toHaveCount(0);

  await page.getByTestId('language-switcher').click();
  await expect(page).toHaveURL('/ar');
  await expect(page.getByTestId('banner-plan-expiry')).toContainText('ينتهي اشتراكك في');
});

test('AC-11: non-owners never see the plan banner', async ({ page }) => {
  await login(page, 'teacher@myschool.local');
  await expect(page.getByTestId('home-welcome')).toBeVisible();
  await expect(page.getByTestId('banner-plan-expiry')).toHaveCount(0);
});

test('AC-8: suspended organization → banner for every role, reads still work', async ({ page }) => {
  await stub('/__stub/organizations/status', { organizationId: ORG_B, status: 'SUSPENDED' });
  await login(page, 'secretary.b@myschool.local', '/ar');
  await expect(page.getByTestId('banner-suspended')).toContainText('الحساب معلّق');
  await expect(page.getByTestId('home-organization')).toHaveText('مدرسة الأمل');

  await stub('/__stub/organizations/status', { organizationId: ORG_A, status: 'SUSPENDED' });
  const owner = await page.context().browser()!.newPage();
  await login(owner, 'owner.a@myschool.local');
  await expect(owner.getByTestId('banner-suspended')).toContainText(
    'Compte suspendu : consultation seule',
  );
  await expect(owner.getByTestId('banner-plan-expiry')).toBeVisible();
  await owner.close();
});

test('AC-9: an archived organization disappears; its only member gets "no active organization"', async ({
  page,
}) => {
  await stub('/__stub/organizations/status', { organizationId: ORG_B, status: 'ARCHIVED' });
  await login(page, 'secretary.b@myschool.local', '/fr');
  await expect(page.getByTestId('header-organization')).toHaveText('Aucune organisation');
  await expect(page.getByTestId('home-no-tenant')).toBeVisible();

  // The teacher (A + B) no longer gets B in the switcher (only one organization left).
  const teacher = await page.context().browser()!.newPage();
  await login(teacher, 'teacher@myschool.local');
  await expect(teacher.getByTestId('tenant-switcher')).toHaveCount(0);
  await teacher.close();
});
