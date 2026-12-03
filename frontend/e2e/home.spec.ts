import { expect, test } from '@playwright/test';

test('home page shows the backend version from /api/v1/system/info', async ({ page }) => {
  await page.route('**/api/v1/system/info', (route) =>
    route.fulfill({
      json: {
        name: 'myschool-backend',
        version: '9.9.9-e2e',
        buildTime: '2026-12-03T12:00:00Z',
      },
    }),
  );

  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'MySchool' })).toBeVisible();
  await expect(page.getByTestId('system-info-name')).toHaveText('myschool-backend');
  await expect(page.getByTestId('system-info-version')).toHaveText('9.9.9-e2e');
});
