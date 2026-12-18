import { expect, test } from '@playwright/test';
import { login, stub } from './helpers';
import {
  addEstablishment,
  establishmentIdOf,
  fillOrganization,
  fillYear,
  FRESH_OWNER,
  next,
  TERMS,
} from './setup-helpers';

// F-101 wizard against the stub (design §11): a fresh owner goes from the empty organization to
// DONE; resume after leaving; key error states.
test.beforeEach(async () => {
  await stub('/__stub/reset', {});
});

test('AC-1…AC-7: a fresh owner completes the wizard, home stops redirecting', async ({ page }) => {
  test.setTimeout(120_000);
  // AC-1: home → wizard at the first step.
  await login(page, FRESH_OWNER);
  await expect(page).toHaveURL('/fr/setup/organization');
  await expect(page.getByTestId('step-ORGANIZATION')).toHaveAttribute('aria-current', 'step');

  // 1. Organization: AR legal name missing → warning (AC-2), then filled.
  await expect(page.getByTestId('warning-legal-name-ar')).toBeVisible();
  await fillOrganization(page);
  await expect(page).toHaveURL('/fr/setup/establishments');
  await expect(page.getByTestId('step-ORGANIZATION')).toHaveAttribute('data-state', 'completed');

  // 2. Establishments: "Suivant" without any → setup.stepIncomplete.
  await next(page);
  await expect(page.getByTestId('establishments-error')).toContainText("n'est pas encore complète");
  // Decision 1 helper: two cycles, "one establishment per cycle"; preview and AR warnings.
  await page.getByTestId('establishment-add').click();
  const dialog = page.getByTestId('establishment-dialog');
  await dialog.locator('#est-nameFr').fill('École Ennakhil');
  await dialog.getByTestId('cycle-PRIMARY').check();
  await dialog.getByTestId('cycle-SECONDARY').check();
  await dialog.getByTestId('split-per-cycle').check();
  await expect(dialog.getByTestId('split-names')).toContainText('École Ennakhil — Primaire');
  await expect(dialog.getByTestId('split-names')).toContainText('École Ennakhil — Secondaire');
  await expect(dialog.getByTestId('establishment-ar-warning')).toBeVisible();
  await dialog.locator('#est-nameAr').fill('مدرسة النخيل');
  await expect(dialog.getByTestId('preview-ar')).toContainText('مدرسة النخيل');
  await dialog.getByTestId('establishment-submit').click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('establishment-card')).toHaveCount(2);
  await expect(page.getByTestId('establishment-name').first()).toHaveText(
    'École Ennakhil — Primaire',
  );
  await next(page);

  // 3. Academic year of establishment 1: AC-4 field error, then valid.
  await expect(page).toHaveURL(/\/fr\/setup\/[0-9a-f-]{36}\/academic-year$/);
  const primary = await establishmentIdOf(page);
  await fillYear(page, [TERMS[0], ['2026-12-19', '2027-03-13'], TERMS[2]]);
  await next(page);
  await expect(page.locator('#term-1-startDate-error')).toHaveText(
    'Le trimestre doit commencer après la fin du précédent.',
  );
  await page.locator('#term-1-startDate').fill('2027-01-04');
  await next(page);

  // 4. Levels: the primary levels are pre-ticked (AC-5); untick 6B.
  await expect(page).toHaveURL(`/fr/setup/${primary}/levels`);
  await expect(page.getByTestId('level-check-PRIMARY_1')).toBeChecked();
  await expect(page.getByTestId('level-check-SECONDARY_1')).not.toBeVisible(); // other cycle, collapsed
  await page.getByTestId('level-check-PRIMARY_6').uncheck();
  await next(page);

  // 5. Classes: generate, rename one to a duplicate (error), fix it (AC-7).
  await expect(page).toHaveURL(`/fr/setup/${primary}/classes`);
  await page.getByTestId('generator-count-1B').fill('2');
  await page.getByTestId('generate-classes').click();
  await expect(page.getByTestId('generated-row')).toHaveCount(6); // 1B1, 1B2, 2B1…5B1
  await page.getByTestId('generated-name-1').fill('1b1');
  await expect(page.getByTestId('generated-name-error-1')).toHaveText('Ce nom est déjà utilisé.');
  await next(page);
  await expect(page.getByTestId('classes-field-errors')).toBeVisible();
  await expect(page).toHaveURL(`/fr/setup/${primary}/classes`);
  await page.getByTestId('generated-name-1').fill('1B2');
  await next(page);

  // 6. Services: two suggestions with FR/AR names.
  await expect(page).toHaveURL(`/fr/setup/${primary}/services`);
  await page.getByTestId('suggestion-CANTEEN').click();
  await page.getByTestId('suggestion-TRANSPORT').click();
  await expect(page.getByTestId('service-nameAr-0')).toHaveValue('المطعم المدرسي');
  await next(page);

  // Establishment 2 (secondary): copy the year from establishment 1 (AC-3).
  await expect(page).toHaveURL(/\/academic-year$/);
  const secondary = await establishmentIdOf(page);
  expect(secondary).not.toBe(primary);
  await expect(page.getByTestId('copy-from')).toBeVisible();
  await page.getByTestId('copy-apply').click();
  await expect(page.locator('#year-label')).toHaveValue('2026-2027');
  await expect(page.locator('#term-2-startDate')).toHaveValue('2027-03-29');
  await next(page);

  // Levels: 2ème–4ème need a section (AC-6).
  await expect(page).toHaveURL(`/fr/setup/${secondary}/levels`);
  await next(page);
  await expect(page.getByTestId('level-error-SECONDARY_3')).toHaveText(
    'Choisissez au moins une section.',
  );
  await page.getByTestId('section-check-SECONDARY_2-LETTERS').check();
  await page.getByTestId('section-check-SECONDARY_3-MATHEMATICS').check();
  await page.getByTestId('level-check-SECONDARY_4').uncheck();
  await next(page);

  await expect(page).toHaveURL(`/fr/setup/${secondary}/classes`);
  await expect(page.getByTestId('generator-row-3M')).toBeVisible();
  await page.getByTestId('generate-classes').click();
  await expect(page.getByTestId('generated-name-2')).toHaveValue('3M1');
  await next(page);
  await expect(page).toHaveURL(`/fr/setup/${secondary}/services`);
  await next(page); // zero services is allowed

  // 7. Done.
  await expect(page).toHaveURL('/fr/setup/done');
  await expect(page.getByTestId('next-invite-staff')).toHaveAttribute('aria-disabled', 'true');
  await page.getByTestId('setup-finish').click();
  await expect(page).toHaveURL('/fr');
  await expect(page.getByTestId('home-welcome')).toBeVisible();
  await page.goto('/fr');
  await expect(page).toHaveURL('/fr');
  await page.goto('/fr/setup');
  await expect(page).toHaveURL('/fr/setup/done');
  await expect(page.getByTestId('setup-completed')).toBeVisible();
});

test('AC-1 resume: leave after the academic year, log in again, land on the levels step', async ({
  page,
  browser,
}) => {
  await login(page, FRESH_OWNER);
  await fillOrganization(page);
  await addEstablishment(page, {
    nameFr: 'École Ennakhil',
    nameAr: 'مدرسة النخيل',
    cycles: ['PRIMARY'],
  });
  await next(page);
  const id = await establishmentIdOf(page);
  await fillYear(page);
  await next(page);
  await expect(page).toHaveURL(`/fr/setup/${id}/levels`);
  await page.close();

  const context = await browser.newContext();
  const again = await context.newPage();
  await login(again, FRESH_OWNER);
  await expect(again).toHaveURL(`/fr/setup/${id}/levels`);
  // Earlier steps stay reachable and keep their data.
  await again.getByTestId(`step-ACADEMIC_YEAR-${id}`).click();
  await expect(again.locator('#term-2-endDate')).toHaveValue('2027-06-30');
  await context.close();
});

test('error states: duplicate establishment name, academic year label format', async ({ page }) => {
  await login(page, FRESH_OWNER);
  await fillOrganization(page);
  await addEstablishment(page, { nameFr: 'École Ennakhil', cycles: ['PRIMARY'] });
  await page.getByTestId('establishment-add').click();
  const dialog = page.getByTestId('establishment-dialog');
  await dialog.locator('#est-nameFr').fill('école ennakhil');
  await dialog.getByTestId('establishment-submit').click();
  await expect(dialog.getByTestId('est-cycles-error')).toHaveText('Ce champ est obligatoire.');
  await dialog.getByTestId('cycle-PREPARATORY').check();
  await dialog.getByTestId('establishment-submit').click();
  await expect(dialog.getByTestId('establishment-form-error')).toHaveText(
    'Un établissement porte déjà ce nom.',
  );
  await dialog.getByRole('button', { name: 'Annuler' }).last().click();
  await next(page);
  await fillYear(page);
  await page.locator('#year-label').fill('2026-2028');
  await next(page);
  await expect(page.locator('#year-label-error')).toHaveText(
    'Format attendu : 2026-2027 (deux années qui se suivent).',
  );
});
