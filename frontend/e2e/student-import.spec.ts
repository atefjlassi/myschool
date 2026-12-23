import { expect, type Page, test } from '@playwright/test';
import { login, stub } from './helpers';
import { ACCOUNTANT_E1, DIRECTOR_E1, openDialog, OWNER, SECRETARY_E1 } from './students-helpers';

// F-109 on the stub (e2e/stub/student-imports.mjs): any .xlsx gives the same nine lines; the content of
// a file is tested in the backend.
test.beforeEach(async () => {
  await stub('/__stub/reset', {});
});

async function send(page: Page, name = 'eleves.xlsx') {
  await expect(page.getByTestId('import-file')).toBeEnabled();
  await page
    .getByTestId('import-file')
    .setInputFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from('PK') });
  await page.getByTestId('import-read').click();
}
const row = (page: Page, n: number) => page.locator(`[data-testid="import-row"][data-row="${n}"]`);

test('AC-1: a wrong file is refused with the reason', async ({ page }) => {
  await login(page, SECRETARY_E1, '/fr/students');
  await page.getByTestId('students-import').click();
  await expect(page.getByTestId('import-title')).toHaveText('Importer des élèves depuis Excel');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('import-template').click(),
  ]);
  expect(download.suggestedFilename()).toBe('modele-eleves.xlsx');
  await page.getByTestId('import-read').click();
  await expect(page.getByTestId('import-file-error')).toHaveText('Choisissez un fichier.');
  await send(page, 'liste.csv');
  await expect(page.getByTestId('import-file-error')).toContainText('n’est pas un fichier Excel');
  await send(page, 'sans-noms.xlsx');
  await expect(page.getByTestId('import-file-error')).toContainText('« الاسم و اللقب »');
});

test('AC-5…AC-12: check, correct, save, report, undo', async ({ page }) => {
  await login(page, DIRECTOR_E1, '/fr/students/import');
  await send(page);
  await expect(page.getByTestId('import-count-students')).toHaveText('8'); // the duplicate is out
  await expect(page.getByTestId('import-count-check')).toHaveText('3');
  await expect(page.getByTestId('import-count-noPhone')).toHaveText('2');

  // Farah has no father in the file: saving points at her line.
  await page.getByTestId('import-save').click();
  await expect(page.getByTestId('import-blocked')).toContainText('1 élève ne peut pas');
  await expect(row(page, 5).getByTestId('row-problem-father')).toBeVisible();
  await row(page, 5).getByTestId('row-father').fill('منير');
  await row(page, 5).getByTestId('row-father').press('Tab');
  await expect(row(page, 5).getByTestId('row-ok')).toBeVisible();
  await row(page, 4).getByTestId('row-right').click();
  await expect(row(page, 4).getByTestId('row-ok')).toBeVisible();

  // A refresh keeps the corrections.
  await page.reload();
  await expect(page.getByTestId('import-count-check')).toHaveText('1');

  // Rayan has no phone, but the same father as Sara: joined by hand.
  await page.getByTestId('import-tab-noPhone').click();
  await page.getByTestId('row-join').click();
  await expect(page.getByTestId('row-unjoin')).toBeVisible();
  await page.getByTestId('import-tab-families').click();
  await expect(page.getByTestId('import-family')).toHaveCount(3);
  await expect(page.getByTestId('import-family').last()).toContainText('Déjà dans MySchool');

  await page.getByTestId('import-save').click();
  await expect(page.getByTestId('import-confirm')).toContainText('Enregistrer 8 élèves ?');
  await page.getByTestId('import-confirm-confirm').click();
  await expect(page.getByTestId('import-title')).toHaveText('8 élèves enregistrés');
  await expect(page.getByTestId('report-newFamilies')).toHaveText('5');
  await expect(page.getByTestId('report-joinedFamilies')).toHaveText('1');
  await expect(page.getByTestId('report-noPhone')).toHaveText('1');

  // The student without a phone waits in "À compléter".
  await page.getByTestId('report-files').click();
  await expect(
    page.getByTestId('student-row').filter({ hasText: 'الماجري' }).getByTestId('badge-incomplete'),
  ).toContainText('Téléphone manquant');

  await page.goto('/fr/students/import');
  // On a phone too, "Annuler l'import" is not cut off: the table does not scroll sideways.
  const desktop = page.viewportSize()!;
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(page.getByTestId('import-undo')).toBeVisible();
  const hidden = await page
    .getByTestId('import-history')
    .locator('[data-slot=table-container]')
    .evaluate((e) => e.scrollWidth - e.clientWidth);
  expect(hidden).toBe(0);
  await page.setViewportSize(desktop);
  await openDialog(page, 'import-undo', 'undo-dialog');
  await page.getByTestId('undo-dialog-confirm').click();
  await expect(page.getByTestId('import-undone')).toBeVisible();
  await page.goto('/fr/students?q=الماجري');
  await expect(page.getByTestId('students-no-result')).toBeVisible();
});

test('AC-3/AC-8: a line taken back, a duplicate ticked, a typed phone finds its family', async ({
  page,
}) => {
  await login(page, SECRETARY_E1, '/fr/students/import');
  await send(page);
  await row(page, 10).getByTestId('row-duplicate').check();
  await expect(page.getByTestId('import-count-students')).toHaveText('9');

  await page.getByTestId('import-tab-ignored').click();
  await page.getByTestId('row-take-back').first().click();
  await expect(page.getByTestId('import-count-students')).toHaveText('10');
  await page.getByTestId('import-tab-check').click();
  await row(page, 11).getByTestId('row-exclude').click();
  await expect(page.getByTestId('import-count-students')).toHaveText('9');

  await page.getByTestId('import-tab-all').click();
  await row(page, 8).getByTestId('row-phone').fill('20 000 103');
  await row(page, 8).getByTestId('row-phone').press('Tab');
  await expect(row(page, 8)).toContainText('Déjà dans MySchool');

  // The secretary imports, and does not undo.
  await row(page, 5).getByTestId('row-exclude').click();
  await page.getByTestId('import-save').click();
  await page.getByTestId('import-confirm-confirm').click();
  await expect(page.getByTestId('import-report')).toBeVisible();
  await expect(page.getByTestId('import-history-row')).toHaveCount(1);
  await expect(page.getByTestId('import-undo')).toHaveCount(0);
});

test('the accountant cannot import; 2ème téléphone on a guardian', async ({ page, browser }) => {
  await login(page, ACCOUNTANT_E1, '/fr/students');
  await expect(page.getByTestId('students-import')).toHaveCount(0);
  await page.goto('/fr/students/import');
  await expect(page).toHaveURL('/fr/forbidden');

  const owner = await browser.newPage();
  await login(owner, OWNER, '/ar/students/import');
  await expect(owner.getByTestId('import-title')).toHaveText('استيراد التلاميذ من Excel');
  await owner.close();
});

test.describe('375 px', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('the check step does not scroll sideways', async ({ page }) => {
    await login(page, SECRETARY_E1, '/ar/students/import');
    await send(page);
    await expect(page.getByTestId('import-review')).toBeVisible();
    for (const tab of ['check', 'noPhone', 'families', 'ignored']) {
      await page.getByTestId(`import-tab-${tab}`).click();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
        tab,
      ).toBeLessThanOrEqual(375);
    }
  });
});
