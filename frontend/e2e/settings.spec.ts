import { expect, test } from '@playwright/test';
import { choose, login, stub } from './helpers';
import { openDialog } from './students-helpers';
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
  await openDialog(page, row.getByTestId('class-edit'), 'edit-class-dialog');
  await page.locator('#class-name').fill('1B2');
  await page.getByTestId('class-save').click();
  await expect(page.locator('#class-name-error')).toHaveText('Ce nom est déjà utilisé.');
  await page.locator('#class-name').fill('1B-A');
  await page.getByTestId('class-save').click();
  await expect(page.getByTestId('class-table-saved')).toBeVisible();
  await expect(page.locator('[data-testid="class-row"][data-name="1B-A"]')).toBeVisible();
});

test('AC-8a: unticking a level that has classes deactivates both, ticking it brings it back', async ({
  page,
}) => {
  await login(page, 'owner.a@myschool.local');
  await page.goto(`/fr/settings/establishments/${EST_A1}/levels`);
  await page.getByTestId('level-check-PREPARATORY_9').uncheck();
  await page.getByTestId('settings-save').click();
  const dialog = page.getByTestId('in-use-dialog');
  await expect(dialog).toContainText('9ème année de base');
  await dialog.getByTestId('in-use-deactivate').click();
  await expect(page.getByTestId('levels-saved')).toBeVisible();
  const level = page.getByTestId('level-PREPARATORY_9');
  await expect(level.getByTestId('badge-inactive')).toBeVisible();
  await expect(page.getByTestId('level-check-PREPARATORY_9')).not.toBeChecked();

  // Its classes were deactivated with it, and cannot be reactivated alone.
  await page.getByTestId('est-tab-classes').click();
  const class9B1 = page.locator('[data-testid="class-row"][data-name="9B1"]');
  await expect(class9B1.getByTestId('badge-inactive')).toBeVisible();
  await openDialog(page, class9B1.getByTestId('class-edit'), 'edit-class-dialog');
  await page.getByTestId('class-toggle').click();
  await expect(page.getByTestId('class-active-error')).toHaveText(
    "Ce niveau n'est pas ouvert cette année.",
  );
  await page.keyboard.press('Escape');

  await page.getByTestId('est-tab-levels').click();
  await page.getByTestId('level-check-PREPARATORY_9').check();
  await page.getByTestId('settings-save').click();
  await expect(page.getByTestId('levels-saved')).toBeVisible();
  await expect(level.getByTestId('badge-inactive')).toHaveCount(0);
});

test('AC-8b: a changed level is saved in its row; the bar of the unsaved changes stays visible', async ({
  page,
}) => {
  await login(page, 'owner.a@myschool.local');
  for (const [width, row] of [
    [1280, 'row'],
    [375, 'phone'],
  ] as const) {
    await page.setViewportSize({ width, height: 700 });
    await page.goto(`/fr/settings/establishments/${EST_A1}/levels`);
    await page.getByTestId('code-PRIMARY_1').fill(`A${width}`);
    await expect(page.getByTestId('unsaved-bar')).toBeInViewport({ ratio: 0.95 });
    await page.getByTestId('code-PRIMARY_2').fill('B2');
    await expect(page.getByTestId('unsaved-bar')).toContainText('2 changements non enregistrés');
    // Not cut at the side of the screen.
    const undo = (await page.getByTestId(`${row}-PRIMARY_2-undo`).boundingBox())!;
    expect(undo.x + undo.width).toBeLessThanOrEqual(width);
    await page.getByTestId(`${row}-PRIMARY_1-save`).click();
    await expect(page.getByTestId('levels-saved')).toBeVisible();
    await expect(page.getByTestId('unsaved-bar')).toContainText('1 changement non enregistré');
    await expect(page.getByTestId('code-PRIMARY_2')).toHaveValue('B2');
    await page.getByTestId(`${row}-PRIMARY_2-undo`).click();
    await expect(page.getByTestId('unsaved-bar')).toHaveCount(0);
  }
});

test('AC-7: several classes are created from Settings; the year stays chosen across tabs', async ({
  page,
}) => {
  await login(page, 'owner.a@myschool.local');
  await page.goto(`/fr/settings/establishments/${EST_A1}/classes`);
  await openDialog(page, page.getByTestId('classes-create-many'), 'create-classes-dialog');
  await page.locator('#create-count').fill('2');
  await expect(page.getByTestId('create-preview')).toContainText('2 classes à créer');
  await page.getByTestId('create-classes-submit').click();
  await expect(page.getByTestId('create-classes-dialog')).toBeHidden();
  await expect(page.getByTestId('class-table-saved')).toBeVisible();

  // A year without a published calendar: 15/09 and 30/06, terms to type.
  await page.getByTestId('est-tab-academic-years').click();
  await page.getByTestId('year-new').click();
  await expect(page.locator('#year-label')).toHaveValue('2027-2028');
  await expect(page.locator('#year-startDate')).toHaveValue('15/09/2027');
  await expect(page.locator('#term-0-startDate')).toHaveValue('');
});

test('an establishment added after the setup shows what is left and is completed on its own', async ({
  page,
}) => {
  await login(page, 'owner.a@myschool.local');
  await page.goto('/fr/settings/establishments');
  await expect(page.getByTestId('establishment-ready')).toHaveCount(1); // the Lycée is not set up
  await openDialog(page, page.getByTestId('establishment-add'), 'establishment-dialog');
  await page.locator('#est-nameFr').fill('École Nouvelle');
  await page.getByTestId('cycle-PRIMARY').check();
  await page.getByTestId('establishment-submit').click();
  const card = page.getByTestId('establishment-card').filter({ hasText: 'École Nouvelle' });
  await expect(card.getByTestId('establishment-missing')).toContainText('4 étapes à terminer');
  await card.getByTestId('establishment-finish').click();
  await expect(page).toHaveURL(/\/setup\/[0-9a-f-]{36}\/academic-year$/);
  await expect(page.getByTestId('year-note')).toBeVisible(); // dates of another establishment
  await page.getByTestId('wizard-next').click();
  await expect(page).toHaveURL(/\/setup\/[0-9a-f-]{36}\/levels$/);
});

test('AC-10: a DIRECTOR sees only their establishment, no organization page, no wizard redirect', async ({
  page,
}) => {
  await login(page, DIRECTOR_A1);
  await expect(page).toHaveURL('/fr');
  await page.getByTestId('app-sidebar').getByTestId('nav-settings').click();
  await page.getByTestId('app-sidebar').getByTestId('nav-settings-establishments').click();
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
  await expect(page.getByTestId('wizard-next')).toHaveCount(0);

  // Their own establishment's data is editable (steps 3–6).
  await page.goto(`/fr/settings/establishments/${EST_A1}/services`);
  await openDialog(page, page.getByTestId('service-add'), 'service-dialog');
  await choose(page.getByTestId('service-type'), 'DAYCARE');
  await page.getByTestId('service-save').click();
  await expect(page.locator('[data-testid="service-item"][data-type="DAYCARE"]')).toBeVisible();
});
