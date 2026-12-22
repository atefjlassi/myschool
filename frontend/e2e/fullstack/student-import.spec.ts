import { expect, test } from '@playwright/test';
import { openDialog } from '../students-helpers';
import { keycloakLogin } from './helpers';
import { arabicStamp, workbook } from './workbook';

// F-109 AC-1…AC-12 on the real stack: the backend reads a real .xlsx, saves it, then undoes it.
// Invented people; the last name and the phones are new on every run.
test('Excel import: read, confirm a name, save, then undo', async ({ page }) => {
  const now = Date.now();
  const lastName = arabicStamp(now);
  const phone = (n: number) => Number(`2${String(now + n).slice(-7)}`);
  const file = workbook([
    ['الاسم و اللقب', 'العنوان', '*', 'الجنس', 'رقم الهاتف', 'التسجيل'],
    [`ياسين محمد ${lastName}`, 'أريانة', null, 'ذكر', phone(1), 50],
    [`لينا محمد ${lastName}`, 'أريانة', null, 'أنثى', phone(1), 50], // same phone: same family
    [`محمد أمين سامي ${lastName}`, 'المرسى', null, 'ذكر', phone(2), 50], // four words: to check
    [`آدم حاتم ${lastName}`, null, null, 'ذكر', null, 50], // no phone
    ['مجموع الأشهر', 99, null, null, null, 200], // a total, not a student
  ]);

  await page.goto('/fr/students/import');
  await keycloakLogin(page, 'owner.a@myschool.local');
  await expect(page.getByTestId('import-file')).toBeEnabled();
  await page
    .getByTestId('import-file')
    .setInputFiles({ name: 'eleves.xlsx', mimeType: 'application/octet-stream', buffer: file });
  await page.getByTestId('import-read').click();

  await expect(page.getByTestId('import-count-students')).toHaveText('4');
  await expect(page.getByTestId('import-count-check')).toHaveText('1');
  await expect(page.getByTestId('import-count-noPhone')).toHaveText('1');
  await page.getByTestId('import-tab-check').click();
  await page.getByTestId('row-right').click();
  await expect(page.getByTestId('import-count-check')).toHaveText('0');

  await page.getByTestId('import-save').click();
  await expect(page.getByTestId('import-confirm')).toContainText('Enregistrer 4 élèves ?');
  await page.getByTestId('import-confirm-confirm').click();
  await expect(page.getByTestId('import-title')).toHaveText('4 élèves enregistrés');
  await expect(page.getByTestId('report-newFamilies')).toHaveText('3');

  const found = `/fr/students?q=${encodeURIComponent(lastName)}`;
  await page.goto(found);
  await expect(page.getByTestId('student-row')).toHaveCount(4);

  // Undone from a phone: the button is not cut off (the table does not scroll sideways).
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/fr/students/import');
  await expect(page.getByTestId('import-undo').first()).toBeVisible();
  const hidden = await page
    .getByTestId('import-history')
    .locator('[data-slot=table-container]')
    .evaluate((e) => e.scrollWidth - e.clientWidth);
  expect(hidden).toBe(0);
  await openDialog(page, page.getByTestId('import-undo').first(), 'undo-dialog');
  await page.getByTestId('undo-dialog-confirm').click();
  await expect(page.getByTestId('import-undone').first()).toBeVisible();
  await page.goto(found);
  await expect(page.getByTestId('students-no-result')).toBeVisible();
  await page.goto(`/fr/families?q=${encodeURIComponent(lastName)}`);
  await expect(page.getByTestId('families-no-result')).toBeVisible();
});
