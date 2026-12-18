import { expect, test } from '@playwright/test';
import { login, stub } from './helpers';
import { addEstablishment, establishmentIdOf, fillYear, FRESH_OWNER, next } from './setup-helpers';

// F-101 AC-11: steps 1–4 in Arabic (RTL, Arabic catalog labels); switching language mid-form
// keeps the unsaved input.
test.beforeEach(async () => {
  await stub('/__stub/reset', {});
});

test('AC-11: the wizard in Arabic, input kept across a language switch', async ({ page }) => {
  test.setTimeout(90_000);
  await login(page, FRESH_OWNER, '/ar');
  await expect(page).toHaveURL('/ar/setup/organization');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByTestId('step-title')).toHaveText('المؤسسة');
  await expect(page.locator('#legalNameAr')).toHaveAttribute('dir', 'rtl');

  // Unsaved input survives FR ⇄ AR (sessionStorage draft).
  await page.locator('#legalNameAr').fill('مدرسة النخيل');
  await page.locator('#addressFr').fill('5 rue des Palmiers, Sfax');
  await page.getByTestId('language-switcher').click();
  await expect(page).toHaveURL('/fr/setup/organization');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(page.locator('#legalNameAr')).toHaveValue('مدرسة النخيل');
  await expect(page.locator('#addressFr')).toHaveValue('5 rue des Palmiers, Sfax');
  await page.getByTestId('language-switcher').click();
  await expect(page).toHaveURL('/ar/setup/organization');
  await expect(page.locator('#addressFr')).toHaveValue('5 rue des Palmiers, Sfax');
  await next(page);

  // Step 2: Arabic cycle labels from the catalog.
  await expect(page).toHaveURL('/ar/setup/establishments');
  await page.getByTestId('establishment-add').click();
  await expect(page.getByTestId('establishment-dialog')).toContainText('المرحلة الابتدائية');
  await page
    .getByTestId('establishment-dialog')
    .getByRole('button', { name: 'إلغاء' })
    .last()
    .click();
  await addEstablishment(page, {
    nameFr: 'École Ennakhil',
    nameAr: 'مدرسة النخيل',
    cycles: ['PRIMARY'],
  });
  await expect(page.getByTestId('establishment-card')).toContainText('المرحلة الابتدائية');
  await next(page);

  // Step 3: term labels in Arabic; dates stay ISO (Latin digits).
  const id = await establishmentIdOf(page);
  await expect(page.getByTestId('term-1')).toContainText('الثلاثي الأول');
  await fillYear(page);
  await next(page);

  // Step 4: Arabic catalog labels, RTL layout.
  await expect(page).toHaveURL(`/ar/setup/${id}/levels`);
  await expect(page.getByTestId('level-PRIMARY_1')).toContainText('السنة الأولى أساسي');
  await expect(page.getByTestId('step-title')).toHaveText('المستويات والشعب');
  await expect(page.getByTestId(`step-LEVELS-${id}`)).toHaveAttribute('aria-current', 'step');
  await next(page);
  await expect(page).toHaveURL(`/ar/setup/${id}/classes`);
});
