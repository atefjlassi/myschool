import { expect, test } from '@playwright/test';
import { login, stub } from './helpers';
import { DIRECTOR_E1, fillGuardian, fillStudent, OWNER, studentIdOf } from './students-helpers';

// F-102 Settings → Matricules (design §3.8, AC-25…AC-27, Q8) on the stub.
test.beforeEach(async () => {
  await stub('/__stub/reset', {});
});

test('AC-27: the owner sets a prefix; the next registration uses it', async ({ page }) => {
  await login(page, OWNER, '/fr/settings/organization');
  await page.getByTestId('nav-settings-matricules').click();
  await expect(page).toHaveURL('/fr/settings/matricules');
  await expect(page.getByTestId('mat-next')).toHaveText('00015');
  await page.getByTestId('mat-prefix').fill('ol/');
  await expect(page.getByTestId('mat-next')).toHaveText('—');
  await page.getByTestId('mat-prefix').fill('ol-');
  await page.getByTestId('mat-width').selectOption('6');
  await expect(page.getByTestId('mat-next')).toHaveText('OL-000015');
  await page.getByTestId('mat-save').click();
  await expect(page.getByTestId('matricules-saved')).toBeVisible();

  await page.goto('/fr/students/new');
  await expect(page.getByTestId('s-matricule-auto').locator('..')).toContainText('OL-000015');
  await fillGuardian(page, 0, {
    phone: '55 999 000',
    relationship: 'MOTHER',
    lastNameFr: 'Kharrat',
    firstNameFr: 'Nadia',
  });
  await page.getByTestId('s-establishmentId').selectOption({ label: 'École Les Oliviers' });
  await fillStudent(page, { lastNameFr: 'Kharrat', firstNameFr: 'Youssef' });
  await page.getByTestId('registration-save').click();
  await studentIdOf(page);
  await expect(page.getByTestId('done-status')).toContainText('OL-000015');
});

test('Q8: a director has no Matricules page in the menu and the URL is forbidden', async ({
  page,
}) => {
  await login(page, DIRECTOR_E1, '/fr/settings/establishments');
  await expect(page.getByTestId('nav-settings')).toBeVisible();
  await expect(page.getByTestId('nav-settings-matricules')).toHaveCount(0);
  await page.goto('/fr/settings/matricules');
  await expect(page).toHaveURL('/fr/forbidden');
});
