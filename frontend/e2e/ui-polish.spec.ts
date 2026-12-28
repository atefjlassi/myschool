import { expect, test } from '@playwright/test';
import { login, stub } from './helpers';
import { FAMILY_BEN_SALAH, OWNER, SECRETARY_E1, YASSINE } from './students-helpers';
import { E1 } from './payments-helpers';

// UI polish pass: sidebar current page, required markers, page-title scale, mobile filters.
test.beforeEach(async () => {
  await stub('/__stub/reset', {});
});

test('sidebar: the section of the current page has aria-current (records included)', async ({
  page,
}) => {
  await login(page, OWNER, `/fr/students/${YASSINE}`);
  const sidebar = page.getByTestId('app-sidebar');
  await expect(sidebar.getByTestId('nav-students')).toHaveAttribute('aria-current', 'page');
  await expect(sidebar.locator('[aria-current="page"]')).toHaveCount(1);
  await expect(page.getByTestId('student-title')).toHaveCSS('font-size', '28px');

  await page.goto(`/fr/families/${FAMILY_BEN_SALAH}`);
  await expect(page.getByTestId('family-title')).toBeVisible();
  await expect(sidebar.getByTestId('nav-families')).toHaveAttribute('aria-current', 'page');
  await expect(sidebar.getByTestId('nav-students')).not.toHaveAttribute('aria-current', 'page');

  await page.goto('/fr/settings/matricules');
  await expect(sidebar.getByTestId('nav-settings-matricules')).toHaveAttribute(
    'aria-current',
    'page',
  );
});

test('AR: the trail above a record goes back to its list, in the same language', async ({
  page,
}) => {
  await login(page, OWNER, `/ar/students/${YASSINE}`);
  const trail = page.getByRole('navigation', { name: 'مسار التنقل' });
  await expect(trail.locator('[aria-current="page"]')).toHaveText(
    await page.getByTestId('student-title').innerText(),
  );
  await trail.getByRole('link', { name: 'التلاميذ' }).click();
  await expect(page).toHaveURL('/ar/students');
  await expect(page.getByTestId('students-title')).toBeVisible();
});

test('registration: "* champ obligatoire" legend, the main guardian phone is required', async ({
  page,
}) => {
  await login(page, SECRETARY_E1, '/fr/students/new');
  await expect(page.getByTestId('registration-title')).toHaveCSS('font-size', '28px');
  await expect(page.getByTestId('required-legend')).toHaveText('* champ obligatoire');
  await expect(page.getByTestId('g0-phone')).toHaveAttribute('aria-required', 'true');
  await expect(page.getByTestId('g0-relationship')).toHaveAttribute('aria-required', 'true');
  await expect(page.getByTestId('g0-email')).not.toHaveAttribute('aria-required', 'true');
  // iOS does not zoom on focus: form controls are 16px below md.
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(page.getByTestId('g0-phone')).toHaveCSS('font-size', '16px');
});

test.describe('375 px lists', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('students: search visible, filters behind "Filtres" with the active count', async ({
    page,
  }) => {
    await login(page, OWNER, '/fr/students');
    await expect(page.getByTestId('students-table')).toBeVisible();
    await expect(page.getByTestId('students-search')).toBeVisible();
    await expect(page.getByTestId('students-age')).toBeHidden();
    const toggle = page.getByTestId('filters-toggle');
    await expect(toggle).toBeEnabled(); // hydrated
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await page.getByTestId('students-age').selectOption('6-11');
    await expect(page).toHaveURL(/age=6-11/);
    await expect(page.getByTestId('filters-count')).toHaveText('1');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      375,
    );
  });

  test('AR: the current tab is in view when the row of tabs is wider than the screen', async ({
    page,
  }) => {
    await login(page, OWNER, `/ar/settings/establishments/${E1}/services`);
    const tab = page.getByTestId('est-tab-services');
    await expect(tab).toHaveAttribute('aria-current', 'page');
    await expect(tab).toBeInViewport({ ratio: 0.95 });
    await page.getByTestId('est-tab-classes').click();
    await expect(page.getByTestId('est-tab-classes')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('est-tab-classes')).toBeInViewport({ ratio: 0.95 });
  });

  test('AR: the sheet marks the current section too', async ({ page }) => {
    await login(page, OWNER, '/ar/families');
    await expect(page.getByTestId('families-title')).toBeVisible();
    await page.getByTestId('mobile-nav-trigger').click();
    const sheet = page.getByTestId('mobile-nav');
    await expect(sheet.getByTestId('nav-families')).toHaveAttribute('aria-current', 'page');
  });
});
