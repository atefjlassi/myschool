import { expect, test } from '@playwright/test';
import { login, stub } from './helpers';
import { DIRECTOR_E1, FAMILY_BEN_SALAH, openDialog, SECRETARY_E1 } from './students-helpers';

// F-102 families and guardians (design §3.2, §3.7, AC-13…AC-16, AC-20) on the stub.
test.beforeEach(async () => {
  await stub('/__stub/reset', {});
});

test('AC-20: family list searched by guardian name or phone', async ({ page }) => {
  await login(page, SECRETARY_E1, '/fr');
  await page.getByTestId('app-sidebar').getByTestId('nav-students').click();
  // IMP-007: the search of the students finds a parent, and Familles is a button next to the title.
  await page.getByTestId('students-search').fill('Trabelsi');
  await expect(page.getByTestId('student-family').first()).toHaveText('Famille Ben Salah');
  await page.getByTestId('students-families').click();
  await expect(page).toHaveURL('/fr/families');
  // Families with an E1 child only: not Kefi (child in E2 only) nor Bouslama (no student, G6).
  // 7 with an active child, then the 2 whose children are all archived.
  await expect(page.getByTestId('family-row')).toHaveCount(7);
  await expect(page.getByTestId('tab-WITHOUT_ACTIVE_STUDENT-count')).toHaveText('2');
  await page.getByTestId('families-search').fill('Trabelsi');
  await expect(page.getByTestId('family-row')).toHaveCount(1);
  await expect(page.getByTestId('family-name')).toHaveText('Famille Ben Salah');
  await page.getByTestId('families-search').fill('20 000 109');
  await expect(page.getByTestId('family-name')).toHaveText('Famille Sassi');
  await expect(page.getByTestId('family-children').getByTestId('family-child')).toHaveCount(2);
  await page.getByTestId('families-search').fill('20 000 113');
  await expect(page.getByTestId('families-no-result')).toBeVisible();
});

test('AC-13…AC-16: add guardians up to 4, phone in use, make primary, remove', async ({ page }) => {
  await login(page, SECRETARY_E1, `/fr/families/${FAMILY_BEN_SALAH}`);
  await expect(page.getByTestId('family-title')).toHaveText('Famille Ben Salah');
  const card = page.getByTestId('guardians-card');
  await expect(card).toContainText('Tuteurs (2/4)');

  // AC-16: a phone used by another family's guardian.
  await openDialog(page, 'guardian-add', 'guardian-dialog');
  let dialog = page.getByTestId('guardian-dialog');
  await dialog.getByTestId('gd-phone').fill('20 000 103');
  await dialog.getByTestId('gd-relationship').selectOption('GRANDPARENT');
  await dialog.getByTestId('gd-lastNameFr').fill('Ben Salah');
  await dialog.getByTestId('gd-firstNameFr').fill('Habib');
  await dialog.getByTestId('guardian-save').click();
  await expect(dialog.locator('#gd-phone-error')).toHaveText(
    'Ce numéro est déjà utilisé par un autre tuteur.',
  );
  await dialog.getByTestId('gd-phone').fill('');
  await dialog.getByTestId('guardian-save').click();
  await expect(page.getByTestId('done-status')).toHaveText('Famille mise à jour.');
  await expect(card).toContainText('Tuteurs (3/4)');

  // The new guardian has no phone: "Rendre principal" is disabled with its reason (AC-14).
  const habib = page.getByTestId('guardian-row').filter({ hasText: 'Habib' });
  await habib.getByTestId('guardian-menu').click();
  const makePrimary = page.getByTestId('guardian-make-primary');
  await expect(makePrimary).toHaveAttribute('aria-disabled', 'true');
  await expect(makePrimary).toContainText("Ajoutez d'abord un téléphone à ce tuteur");
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);

  await page.getByTestId('guardian-add').click();
  dialog = page.getByTestId('guardian-dialog');
  await dialog.getByTestId('gd-relationship').selectOption('OTHER');
  await dialog.getByTestId('gd-lastNameAr').fill('بن صالح');
  await dialog.getByTestId('gd-firstNameAr').fill('فاطمة');
  await dialog.getByTestId('guardian-save').click();
  await expect(card).toContainText('Tuteurs (4/4)');
  await expect(page.getByTestId('guardian-add')).toBeDisabled();
  await expect(page.getByTestId('guardian-limit')).toContainText('4 tuteurs, le maximum');

  // Make the mother primary; the father loses the flag.
  const amel = page.getByTestId('guardian-row').filter({ hasText: 'Amel' });
  await amel.getByTestId('guardian-menu').click();
  await page.getByTestId('guardian-make-primary').click();
  await expect(page.getByTestId('primary-dialog')).toContainText(
    'Mohamed Ben Salah reste tuteur de la famille.',
  );
  await page.getByTestId('primary-dialog-confirm').click();
  await expect(page.getByTestId('family-title')).toHaveText('Famille Trabelsi');
  await expect(amel.getByTestId('badge-primary')).toBeVisible();

  // Remove Habib (AC-15).
  await habib.getByTestId('guardian-menu').click();
  await page.getByTestId('guardian-remove').click();
  await page.getByTestId('remove-dialog-confirm').click();
  await expect(card).toContainText('Tuteurs (3/4)');
});

test('household address: 300 characters at most, then saved', async ({ page }) => {
  await login(page, DIRECTOR_E1, `/fr/families/${FAMILY_BEN_SALAH}`);
  await openDialog(page, 'address-edit', 'family-address-input');
  const input = page.getByTestId('family-address-input');
  await input.fill('x'.repeat(301));
  await page.getByTestId('address-save').click();
  await expect(page.locator('#family-address-input-error')).toHaveText('300 caractères au plus.');
  await input.fill('5 rue de Marseille, Tunis');
  await page.getByTestId('address-save').click();
  await expect(page.getByTestId('family-address')).toHaveText('5 rue de Marseille, Tunis');
});

test('AR: family detail in Arabic', async ({ page }) => {
  await login(page, SECRETARY_E1, `/ar/families/${FAMILY_BEN_SALAH}`);
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByTestId('family-title')).toHaveText('عائلة بن صالح');
  await expect(page.getByTestId('guardians-card')).toContainText('الأولياء (2/4)');
  await expect(page.getByTestId('family-fee-other')).toHaveText('مؤسسة أخرى');
});
