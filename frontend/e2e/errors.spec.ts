import { expect, test } from '@playwright/test';
import { login, stub } from './helpers';

test.beforeEach(async () => {
  await stub('/__stub/reset', {});
});

test('AC-19: a 403 from the API shows the translated forbidden page (fr, ar)', async ({ page }) => {
  await login(page, 'owner.a@myschool.local');
  await stub('/__stub/fail', {
    method: 'GET',
    path: '/api/v1/me',
    status: 403,
    code: 'auth.forbidden',
  });

  await page.goto('/fr');
  await expect(page).toHaveURL('/fr/forbidden');
  await expect(page.getByTestId('forbidden-page')).toContainText('Accès refusé');

  await page.goto('/ar');
  await expect(page).toHaveURL('/ar/forbidden');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByTestId('forbidden-page')).toContainText('تم رفض الدخول');
});

test('AC-19: a 401 from the API sends the user back through login', async ({ page }) => {
  await login(page, 'owner.a@myschool.local');
  await stub('/__stub/fail', {
    method: 'GET',
    path: '/api/v1/me',
    status: 401,
    code: 'auth.unauthenticated',
  });

  await page.goto('/fr');
  await expect(page.getByRole('heading', { name: 'Stub Keycloak login' })).toBeVisible();
});

test('the BFF error page translates provider errors', async ({ page }) => {
  await page.goto('/ar/error?code=auth.providerUnavailable');
  await expect(page.getByTestId('error-page')).toContainText('خدمة تسجيل الدخول غير متاحة');
});
