import { expect, type Page, test } from '@playwright/test';
import { login, openFilters, stub } from './helpers';
import {
  ACCOUNTANT_E1,
  DIRECTOR_E1,
  fillGuardian,
  fillStudent,
  openDialog,
  openMore,
  OWNER,
  SECRETARY_E1,
  studentIdOf,
  YASSINE,
} from './students-helpers';

// F-103 on the stub (e2e/stub/enrollments-seed.mjs): 5B2 has 1 place, taken by Yassine; Adam and Eya
// are in 2ème année without a class; Lina and Selma are not enrolled.
test.beforeEach(async () => {
  await stub('/__stub/reset', {});
});

const LINA = '0193b1c2-7a00-7000-8000-000000000c04';
const openClass = async (page: Page, name: string) => {
  await page.getByTestId(`class-link-${name}`).click();
  await expect(page.getByTestId('class-title')).toHaveText(name);
};

test('AC-14/AC-16: classes of the year, then the students without a class are placed', async ({
  page,
}) => {
  await login(page, SECRETARY_E1, '/fr');
  await expect(page.getByTestId('home-count-without-class')).toHaveText('2');
  await page.getByRole('link', { name: 'Les placer' }).click();
  await expect(page.getByTestId('classes-totals')).toContainText('2 élèves sans classe');
  await expect(page.getByTestId('classes-manage')).toHaveCount(0); // SECRETARY
  await expect(page.getByTestId('level-2B').getByTestId('level-without-class')).toHaveText(
    '2 élèves sans classe',
  );

  await openDialog(page, 'place-2B', 'add-students-dialog');
  await page.getByTestId('add-class').selectOption({ index: 1 });
  await expect(page.getByTestId('add-candidate')).toHaveCount(2);
  for (const box of await page.getByTestId('add-candidate').all()) await box.check();
  await expect(page.getByTestId('add-after')).toContainText('2 élèves · 28 places libres');
  await page.getByTestId('add-save').click();
  await expect(page.getByTestId('level-without-class')).toHaveCount(0);
  await expect(page.getByTestId('place-2B')).toHaveCount(0);
  await openClass(page, '2B1');
  await expect(page.getByTestId('class-student')).toHaveCount(2);
});

test('AC-6/AC-15/AC-16: a full class warns, and the user can continue', async ({ page }) => {
  await login(page, SECRETARY_E1, '/fr/classes');
  await openClass(page, '5B2');
  await expect(page.getByTestId('class-students')).toHaveText('1');
  await expect(page.getByTestId('class-places')).toHaveText('0');

  await openDialog(page, 'class-add-students', 'add-students-dialog');
  await expect(page.getByTestId('add-tab-WITHOUT_CLASS')).toContainText('0');
  await page.getByTestId('add-tab-NOT_ENROLLED').click();
  await page.getByTestId('add-search').fill('Lina');
  await expect(page.getByTestId('add-candidate')).toHaveCount(1);
  await page.getByTestId('add-candidate').check();
  await expect(page.getByTestId('capacity-warning')).toContainText('2 élèves pour 1 place.');
  await page.getByTestId('add-save').click();
  await expect(page.getByTestId('add-students-dialog')).toHaveCount(0);
  await expect(page.getByTestId('class-student')).toHaveCount(2);

  // From the class, a student changes class and leaves the list.
  await openDialog(
    page,
    page.getByTestId('class-student').filter({ hasText: 'Lina' }).getByTestId('row-change-class'),
    'change-class-dialog',
  );
  await page.getByTestId('cc-class-5B1').getByRole('radio').check();
  await page.getByTestId('cc-save').click();
  await expect(page.getByTestId('class-student')).toHaveCount(1);
  await expect(page).toHaveURL(/\/fr\/classes\//);
});

test('AC-8/AC-9: change of class with a date, history kept, then cancelled', async ({ page }) => {
  await login(page, DIRECTOR_E1, `/fr/students/${YASSINE}`);
  await expect(page.getByTestId('fact-class')).toHaveText('5B2');
  await expect(page.getByTestId('enrollment-row')).toHaveCount(2);

  await openDialog(page, 'change-class', 'change-class-dialog');
  await page.getByTestId('cc-level').selectOption({ label: '6ème année de base' });
  await page.getByTestId('cc-class-6B1').getByRole('radio').check();
  await page.getByTestId('cc-date').fill('2026-12-01');
  await expect(page.getByTestId('cc-history')).toContainText('du 10 novembre 2026 au 30 novembre');
  await page.getByTestId('cc-save').click();
  await expect(page.getByTestId('done-status')).toHaveText('Classe modifiée.');
  await expect(page.getByTestId('fact-class')).toHaveText('6B1');
  await expect(page.getByTestId('enrollment-row')).toHaveCount(3);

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

test('AC-1: a student not enrolled is enrolled at a level, class later', async ({ page }) => {
  await login(page, SECRETARY_E1, `/fr/students/${LINA}`);
  await openDialog(page, 'enroll-student', 'change-class-dialog');
  await page.getByTestId('cc-save').click();
  await expect(page.getByTestId('cc-level-error')).toBeVisible();
  await page.getByTestId('cc-level').selectOption({ label: '1ère année de base' });
  await page.getByTestId('cc-save').click();
  await expect(page.getByTestId('done-status')).toHaveText('Élève inscrit en classe.');
  await expect(page.getByTestId('fact-class')).toContainText('Sans classe');
});

test('AC-5: registration with level and class, warned when the class is full', async ({ page }) => {
  await login(page, SECRETARY_E1, '/fr/students/new');
  await expect(page.getByTestId('registration-fields')).toBeEnabled();
  await fillGuardian(page, 0, {
    phone: '29 555 101',
    relationship: 'MOTHER',
    lastNameFr: 'Jaziri',
    firstNameFr: 'Salma',
  });
  await fillStudent(page, { lastNameFr: 'Jaziri', firstNameFr: 'Ines' });
  await expect(page.getByTestId('s-class')).toBeDisabled();
  await page.getByTestId('s-level').selectOption({ label: '5ème année de base' });
  await page.getByTestId('s-class').selectOption({ index: 2 });
  await expect(page.getByTestId('capacity-warning')).toContainText('5B2');
  await page.getByTestId('registration-save').click();
  await studentIdOf(page);
  await expect(page.getByTestId('fact-class')).toHaveText('5B2');
});

test('AC-10/AC-11: archived, the student leaves the class; restored, they are back', async ({
  page,
}) => {
  await login(page, DIRECTOR_E1, `/fr/students/${YASSINE}`);
  await openMore(page, 'action-archive');
  await page.getByTestId('archive-reason-LEFT').check();
  await page.getByTestId('archive-confirm').click();
  await expect(page.getByTestId('done-status')).toHaveText('Élève archivé.');
  await expect(page.getByTestId('change-class')).toHaveCount(0);
  await openDialog(page, 'student-restore', 'restore-dialog');
  await page.getByTestId('restore-dialog-confirm').click();
  await expect(page.getByTestId('fact-class')).toHaveText('5B2');
});

test('AC-18/AC-19: the student list by level and class, class next to each name', async ({
  page,
}) => {
  await login(page, OWNER, '/fr/students');
  const yassine = page.getByTestId('student-row').filter({ hasText: 'Yassine' });
  await expect(yassine.getByTestId('student-class')).toHaveText('5B2');
  await openFilters(page);
  await page.getByTestId('students-level').selectOption({ label: '2ème année de base' });
  await expect(page.getByTestId('student-row')).toHaveCount(2);
  await page.getByTestId('students-class').selectOption('without');
  await expect(page.getByTestId('chip-class')).toContainText('Sans classe');
  await expect(page.getByTestId('student-row')).toHaveCount(2);

  // "Non inscrits" have no level: that filter goes.
  await page.getByTestId('students-class').selectOption('none');
  await expect(page).toHaveURL('/fr/students?class=none');
  await expect(page.getByTestId('student-row').filter({ hasText: 'Lina' })).toHaveCount(1);
  await expect(page.getByTestId('students-level')).toHaveValue('');
});

test('AC-17: a class with students cannot be deactivated', async ({ page }) => {
  await login(
    page,
    DIRECTOR_E1,
    '/fr/settings/establishments/0193b1c2-7a00-7000-8000-000000000501/classes',
  );
  const row = page.getByTestId('class-row').filter({ hasText: '5B2' });
  await expect(row.getByTestId('class-students')).toHaveText('1');
  await openDialog(page, row.getByTestId('class-edit'), 'edit-class-dialog');
  await page.getByTestId('class-toggle').click();
  await expect(page.getByTestId('edit-class-dialog')).toContainText('Des élèves sont inscrits ici');
});

test('AR: the accountant reads the classes, places nobody', async ({ page }) => {
  await login(page, ACCOUNTANT_E1, '/ar/classes');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByTestId('level-2B')).toContainText('تلميذان دون قسم');
  await expect(page.getByTestId('place-2B')).toHaveCount(0);
  await openClass(page, '5B2');
  await expect(page.getByTestId('class-add-students')).toHaveCount(0);
  await expect(page.getByTestId('row-change-class')).toHaveCount(0);
});

test.describe('375 px', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('classes, a class and the student page do not scroll sideways', async ({ page }) => {
    await login(page, OWNER, '/fr/classes');
    const width = () => page.evaluate(() => document.documentElement.scrollWidth);
    expect(await width()).toBeLessThanOrEqual(375);
    await openClass(page, '5B2');
    expect(await width()).toBeLessThanOrEqual(375);
    await page.goto(`/ar/students/${YASSINE}`);
    await expect(page.getByTestId('enrollments-table')).toBeVisible();
    expect(await width()).toBeLessThanOrEqual(375);
  });
});
