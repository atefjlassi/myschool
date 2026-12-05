import { expect, test } from '@playwright/test';

test('home page shows the backend name and version from system/info', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'MySchool' })).toBeVisible();
  await expect(page.getByTestId('system-name')).toHaveText('myschool-backend');
  await expect(page.getByTestId('system-version')).toHaveText('9.9.9-e2e');
  // Next.js renders its own role="alert" route announcer, so match our error text only.
  await expect(page.getByText('Backend unavailable.')).toHaveCount(0);
});
