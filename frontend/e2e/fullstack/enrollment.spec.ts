import { expect, test } from '@playwright/test';
import { fillGuardian, fillStudent, openDialog, studentIdOf } from '../students-helpers';
import { keycloakLogin } from './helpers';

// F-103 AC-1, AC-5, AC-8, AC-9 on the real stack: a class at registration, then a change of class.
// A new family per run. The student is taken out of the class at the end, so the seeded classes
// keep their places.
test('registration with a class → change of class → history kept → cancelled', async ({ page }) => {
  const stamp = String(Date.now()).slice(-7);
  await page.goto('/fr/students/new');
  await keycloakLogin(page, 'owner.a@myschool.local');
  await expect(page.getByTestId('registration-fields')).toBeEnabled();

  await fillGuardian(page, 0, {
    phone: `5${stamp}`,
    relationship: 'MOTHER',
    lastNameFr: 'Jaziri',
    firstNameFr: 'Salma',
  });
  await fillStudent(page, { lastNameFr: 'Jaziri', firstNameFr: 'Ines', gender: 'FEMALE' });
  await expect(page.getByTestId('s-class')).toBeDisabled(); // a level first
  await page.getByTestId('s-level').selectOption({ label: '6ème année de base' });
  const firstClass = page.getByTestId('s-class').locator('option').filter({ hasText: '6B1' });
  await page.getByTestId('s-class').selectOption((await firstClass.getAttribute('value'))!);
  await page.getByTestId('registration-save').click();
  const studentId = await studentIdOf(page);
  await expect(page.getByTestId('done-status')).toContainText('Inscription enregistrée');
  await expect(page.getByTestId('fact-class')).toHaveText('6B1');
  await expect(page.getByTestId('enrollment-row')).toHaveCount(1);

  await openDialog(page, 'change-class', 'change-class-dialog');
  await page.getByTestId('cc-class-6B2').getByRole('radio').check();
  await page.getByTestId('cc-save').click();
  await expect(page.getByTestId('done-status')).toHaveText('Classe modifiée.');
  await expect(page.getByTestId('fact-class')).toHaveText('6B2');

  // The database agrees with the page: the class lists the student, the old one does not.
  const rowOf = () => page.locator(`[data-testid="class-student"]:has(a[href*="${studentId}"])`);
  for (const [name, count] of [
    ['6B2', 1],
    ['6B1', 0],
  ] as const) {
    await page.goto('/fr/classes');
    await page.getByTestId(`class-link-${name}`).click();
    await expect(page.getByTestId('class-title')).toHaveText(name);
    await expect(rowOf()).toHaveCount(count);
  }

  await page.goto(`/fr/students/${studentId}`);
  await page.getByTestId('tab-history').click();
  await expect(
    page.getByTestId('history-row').filter({ hasText: 'A changé la classe' }),
  ).toHaveCount(1);

  await page.getByTestId('tab-file').click();
  await openDialog(page, 'change-class', 'change-class-dialog');
  await page.getByTestId('cc-cancel-enrollment').click();
  await page.getByTestId('cancel-enrollment-dialog-confirm').click();
  await expect(page.getByTestId('done-status')).toHaveText('Inscription en classe annulée.');
  await expect(page.getByTestId('fact-class')).toHaveText('Non inscrit');
});
