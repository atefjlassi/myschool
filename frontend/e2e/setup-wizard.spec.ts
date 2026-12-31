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

test('AC-1…AC-7: a fresh owner completes the wizard, home stops proposing it', async ({ page }) => {
  test.setTimeout(120_000);
  // AC-1a: home proposes the setup, it does not force it.
  await login(page, FRESH_OWNER);
  await expect(page).toHaveURL('/fr');
  await expect(page.getByTestId('resume-setup')).toContainText('Aucune étape faite sur 3.');
  await page.getByTestId('resume-setup-link').click();
  await expect(page).toHaveURL('/fr/setup/organization');
  await expect(page.getByTestId('step-context')).toHaveText('Étape 1 sur 3');
  await expect(page.getByTestId('app-sidebar')).toHaveCount(0); // the steps replace the menu
  await expect(page.getByTestId('step-ORGANIZATION')).toHaveAttribute('aria-current', 'step');

  // 1. Organization: AR legal name missing → warning (AC-2), then filled.
  await expect(page.getByTestId('warning-legal-name-ar')).toBeVisible();
  await fillOrganization(page);
  await expect(page).toHaveURL('/fr/setup/establishments');
  await expect(page.getByTestId('step-ORGANIZATION')).toHaveAttribute('data-state', 'completed');

  // 2. Establishments: "Enregistrer et continuer" without any → setup.stepIncomplete.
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

  // 3. Academic year of establishment 1: usual dates pre-filled (AC-3a), AC-4 field error, valid.
  await expect(page).toHaveURL(/\/fr\/setup\/[0-9a-f-]{36}\/academic-year$/);
  const primary = await establishmentIdOf(page);
  await expect(page.getByTestId('year-note')).toContainText('Les dates habituelles en Tunisie');
  await expect(page.locator('#term-1-startDate')).toHaveValue('28/12/2026');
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

  // 5. Classes of every level at once: rename one to a duplicate (error), fix it (AC-7).
  await expect(page).toHaveURL(`/fr/setup/${primary}/classes`);
  await page.getByTestId('plan-count-1B').fill('2');
  await expect(page.getByTestId('plan-class')).toHaveCount(6); // 1B1, 1B2, 2B1…5B1
  await page.getByTestId('plan-naming').click();
  await page.getByTestId('plan-name-1B-1').fill('1b1');
  await expect(page.getByTestId('plan-name-error').first()).toHaveText('Ce nom est déjà utilisé.');
  await next(page);
  await expect(page.getByTestId('classes-field-errors')).toBeVisible();
  await expect(page).toHaveURL(`/fr/setup/${primary}/classes`);
  await page.getByTestId('plan-name-1B-1').fill('1B2');
  await expect(page.getByTestId('wizard-next')).toHaveText(/Créer 6 classes et continuer/);
  await next(page);

  // 6. Services: tick what is offered.
  await expect(page).toHaveURL(`/fr/setup/${primary}/services`);
  await page.getByTestId('service-check-CANTEEN').check();
  await page.getByTestId('service-check-TRANSPORT').check();
  await next(page);

  // Establishment 2 (secondary): the dates of establishment 1 are taken over (AC-3a).
  await expect(page).toHaveURL(/\/academic-year$/);
  const secondary = await establishmentIdOf(page);
  expect(secondary).not.toBe(primary);
  await expect(page.getByTestId('year-note')).toContainText('École Ennakhil — Primaire');
  await expect(page.locator('#term-1-startDate')).toHaveValue('04/01/2027');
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
  await expect(page.getByTestId('plan-3M')).toContainText('3M1');
  await next(page);
  await expect(page).toHaveURL(`/fr/setup/${secondary}/services`);
  await next(page); // zero services is allowed

  // 7. Done.
  await expect(page).toHaveURL('/fr/setup/done');
  await expect(page.getByTestId('step-title')).toHaveText('Tout est prêt');
  await expect(page.getByTestId('summary-row')).toHaveCount(2);
  await expect(page.getByTestId('summary-row').first()).toContainText('2026-2027');
  // F-107 AC-32
  await expect(page.getByTestId('next-invite-staff')).toHaveAttribute('href', '/fr/settings/staff');
  await expect(page.getByTestId('wizard-next')).toHaveText(/Terminer la configuration/);
  await next(page);
  await expect(page).toHaveURL('/fr');
  await expect(page.getByTestId('home-welcome')).toBeVisible();
  await expect(page.getByTestId('resume-setup')).toHaveCount(0);
  await page.goto('/fr/setup');
  await expect(page).toHaveURL('/fr/setup/done');
  await expect(page.getByTestId('setup-completed')).toBeVisible();
});

test('AC-1a resume: leave after the academic year, log in again, resume at the levels step', async ({
  page,
  browser,
}) => {
  await login(page, FRESH_OWNER);
  await page.goto('/fr/setup');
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
  await page.getByTestId('setup-later').click();
  await expect(page).toHaveURL('/fr');
  await expect(page.getByTestId('resume-setup')).toContainText('3 étapes faites sur 7.');
  await page.close();

  const context = await browser.newContext();
  const again = await context.newPage();
  await login(again, FRESH_OWNER);
  await again.getByTestId('resume-setup-link').click();
  await expect(again).toHaveURL(`/fr/setup/${id}/levels`);
  // Earlier steps stay reachable and keep their data.
  await again.getByTestId(`step-ACADEMIC_YEAR-${id}`).click();
  await expect(again.locator('#term-2-endDate')).toHaveValue('30/06/2027');
  await context.close();
});

test('error states: duplicate establishment name, academic year label format', async ({ page }) => {
  await login(page, FRESH_OWNER);
  await page.goto('/fr/setup');
  await fillOrganization(page);
  await addEstablishment(page, { nameFr: 'École Ennakhil', cycles: ['PRIMARY'] });
  await page.getByTestId('establishment-add').click();
  const dialog = page.getByTestId('establishment-dialog');
  await dialog.locator('#est-nameFr').fill('école ennakhil');
  await dialog.getByTestId('establishment-submit').click();
  await expect(dialog.getByTestId('est-cycles-error')).toHaveText('Ce champ est obligatoire.');
  await dialog.getByTestId('cycle-PREPARATORY').check();
  await dialog.getByTestId('establishment-submit').click();
  await expect(page.getByTestId('establishment-form-error')).toHaveText(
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

test('375 px: the steps fold under the top bar', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await login(page, FRESH_OWNER);
  await page.goto('/fr/setup');
  await expect(page.getByTestId('step-title')).toBeVisible();
  await expect(page.getByTestId('wizard-stepper')).toBeHidden();
  const toggle = page.getByTestId('wizard-steps-toggle');
  await expect(toggle).toBeEnabled(); // hydrated
  await toggle.click();
  await page.getByTestId('step-ESTABLISHMENTS').click();
  await expect(page).toHaveURL('/fr/setup/establishments');
  await expect(page.getByTestId('wizard-stepper')).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
