import { expect, test } from '@playwright/test';
import { login, stub } from './helpers';
import { DIRECTOR_A1, EST_A1, EST_A2 } from './setup-helpers';

// F-101 Settings (AC-8, AC-9, AC-10) on the stub: Les Oliviers is fully set up (local seed).
test.beforeEach(async () => {
  await stub('/__stub/reset', {});
});

test('AC-9: owner renames a class; a duplicate name is refused (AC-7)', async ({ page }) => {
  await login(page, 'owner.a@myschool.local');
  await expect(page).toHaveURL('/fr'); // setup DONE: no redirect
  const sidebar = page.getByTestId('app-sidebar');
  await sidebar.getByTestId('nav-settings').click();
  await sidebar.getByTestId('nav-settings-organization').click();
  await expect(page).toHaveURL('/fr/settings/organization');
  await sidebar.getByTestId('nav-settings-establishments').click();
  await expect(page.getByTestId('establishment-card')).toHaveCount(2);
  await page.getByTestId('establishment-open').first().click();
  await expect(page).toHaveURL(`/fr/settings/establishments/${EST_A1}`);
  await expect(page.getByTestId('checklist-CLASSES')).toHaveAttribute('data-state', 'completed');
  await page.getByTestId('est-tab-classes').click();

  const row = page.locator('[data-testid="class-row"][data-name="1B1"]');
  await row.getByTestId('class-name').fill('1B2');
  await row.getByTestId('class-save').click();
  await expect(page.getByTestId('class-name-error')).toHaveText('Ce nom est déjà utilisé.');
  await row.getByTestId('class-name').fill('1B-A');
  await row.getByTestId('class-save').click();
  await expect(page.getByTestId('class-table-saved')).toBeVisible();
  await expect(page.locator('[data-testid="class-row"][data-name="1B-A"]')).toBeVisible();
});

test('AC-8: removing a level that has classes offers to deactivate it instead', async ({
  page,
}) => {
  await login(page, 'owner.a@myschool.local');
  await page.goto(`/fr/settings/establishments/${EST_A1}/levels`);
  await page.getByTestId('level-check-PREPARATORY_9').uncheck();
  await page.getByTestId('settings-save').click();
  const dialog = page.getByTestId('in-use-dialog');
  await expect(dialog).toContainText('9ème année de base');
  await dialog.getByTestId('in-use-deactivate').click();
  await expect(dialog).toBeHidden();
  const row = page.locator('[data-testid="offered-level-row"][data-code="9B"]');
  await expect(row.getByTestId('badge-inactive')).toBeVisible();
  // Its classes were deactivated with it.
  await page.getByTestId('est-tab-classes').click();
  await expect(
    page.locator('[data-testid="class-row"][data-name="9B1"]').getByTestId('badge-inactive'),
  ).toBeVisible();
  // A class cannot be reactivated while its level is deactivated.
  const class9B1 = page.locator('[data-testid="class-row"][data-name="9B1"]');
  await class9B1.getByTestId('class-toggle').click();
  await expect(class9B1.getByTestId('class-active-error')).toHaveText(
    "Ce niveau n'est pas ouvert cette année.",
  );

  // Saving the selection keeps the level deactivated; "Réactiver" (PATCH) brings it back.
  await page.getByTestId('est-tab-levels').click();
  await expect(page.getByTestId('level-check-PREPARATORY_9')).toBeChecked();
  await page.getByTestId('settings-save').click();
  await expect(page.getByTestId('levels-saved')).toBeVisible();
  await expect(page.getByTestId('level-PREPARATORY_9').getByTestId('badge-inactive')).toBeVisible();
  await page.getByTestId('reactivate-9B').click();
  await expect(page.getByTestId('level-PREPARATORY_9').getByTestId('badge-inactive')).toHaveCount(
    0,
  );
  await expect(
    page.locator('[data-testid="offered-level-row"][data-code="9B"]').getByTestId('badge-active'),
  ).toBeVisible();
});

test('AC-10: a DIRECTOR sees only their establishment, no organization page, no wizard redirect', async ({
  page,
}) => {
  await login(page, DIRECTOR_A1);
  await expect(page).toHaveURL('/fr');
  await page.getByTestId('app-sidebar').getByTestId('nav-settings').click();
  await expect(page).toHaveURL('/fr/settings/establishments');
  await expect(page.getByTestId('nav-settings-organization')).toHaveCount(0);
  await expect(page.getByTestId('establishment-card')).toHaveCount(1);
  await expect(page.getByTestId('establishment-name')).toHaveText('École Les Oliviers');
  await expect(page.getByTestId('establishment-add')).toHaveCount(0);
  await expect(page.getByTestId('establishment-edit')).toHaveCount(0);

  // Owner-only pages and the other establishment are out of reach.
  await page.goto('/fr/settings/organization');
  await expect(page.getByTestId('forbidden-page')).toBeVisible();
  await page.goto(`/fr/settings/establishments/${EST_A2}/classes`);
  await expect(page.getByTestId('not-found-page')).toBeVisible();
  await page.goto(`/fr/setup/${EST_A2}/academic-year`);
  await expect(page.getByTestId('not-found-page')).toBeVisible();
  await page.goto('/fr/setup/establishments');
  await expect(page.getByTestId('forbidden-page')).toBeVisible();

  // The wizard shows only E1's steps (all done) and no "Terminer" for a director.
  await page.goto('/fr/setup');
  await expect(page).toHaveURL('/fr/setup/done');
  await expect(page.getByTestId('step-ORGANIZATION')).toHaveCount(0);
  await expect(page.getByTestId(`step-SERVICES-${EST_A1}`)).toHaveAttribute(
    'data-state',
    'completed',
  );
  await expect(page.getByTestId('setup-finish')).toHaveCount(0);

  // Their own establishment's data is editable (steps 3–6).
  await page.goto(`/fr/settings/establishments/${EST_A1}/services`);
  await page.getByTestId('suggestion-DAYCARE').click();
  await page.getByTestId('settings-save').click();
  await expect(page.locator('[data-testid="service-item"][data-type="DAYCARE"]')).toBeVisible();
});
