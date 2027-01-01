import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { login, ORG_A, settled, stub } from './helpers';
import { DIRECTOR_A1, EST_A1, EST_A2 } from './setup-helpers';
import { openDialog } from './students-helpers';

// F-201 on the stub: École Les Oliviers has the levels 1B to 9B, and no subject until a spec fills them.
const OWNER = 'owner.a@myschool.local';
const SECRETARY = 'secretary.a@stub.local';
const TEACHER = 'teacher.a@myschool.local';
const KARIM = '0193b1c2-7a00-7000-8000-000000000104';
const YEAR = '0193b1c2-7a00-7000-8000-000000000601';
const LEVEL_7B = '0193b1c2-7a00-7000-8000-000000000710';
const CLASS_7B1 = '0193b1c2-7a00-7000-8001-000000000810';
const SUBJECTS = `/fr/settings/establishments/${EST_A1}/subjects`;
const LEVEL = `${SUBJECTS}/${LEVEL_7B}?year=${YEAR}`;
const TEACHER_PAGE = `/fr/settings/staff/${KARIM}`;
const CLASS_PAGE = `/fr/classes/${EST_A1}/${YEAR}/${CLASS_7B1}?tab=subjects`;
const ar = (path: string) => path.replace('/fr', '/ar');

test.beforeEach(async () => {
  await stub('/__stub/reset', {});
});

const filled = (subjects: string[] = ['Mathématiques']) =>
  stub('/__stub/subjects', {
    levels: ['7B'],
    teacher: { userId: KARIM, className: '7B1', subjects },
  });
const level = (page: Page, code: string) =>
  page.locator(`[data-testid="subjects-level"][data-code="${code}"]`);
const line = (page: Page, name: string) =>
  page.getByTestId('level-subject').filter({ has: page.getByText(name, { exact: true }) });
const coefficient = (page: Page, name: string) =>
  line(page, name).getByTestId('subject-coefficient');

async function noViolations(page: Page) {
  await settled(page);
  // The disc of the level fades in: on a slow computer the scan can start before it does.
  const disc = page.getByTestId('level-disc').first();
  if ((await disc.count()) > 0) await expect(disc).toHaveCSS('opacity', '1');
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
}

const fits = async (page: Page, width: number) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    width,
  );

test('AC-1 to AC-3: the tab, the preview, then two levels filled at once', async ({ page }) => {
  await login(page, DIRECTOR_A1, `/fr/settings/establishments/${EST_A1}/levels`);
  await page.getByTestId('est-tab-subjects').click();
  await expect(page).toHaveURL(SUBJECTS);
  // 6 levels of primaire, 3 of collège, none of préscolaire.
  await expect(page.getByTestId('subjects-level')).toHaveCount(9);
  await expect(page.getByText('Vos niveaux n’ont pas encore de matières')).toBeVisible();
  await noViolations(page);

  await openDialog(page, level(page, '7B').getByTestId('level-fill'), 'fill-dialog');
  const dialog = page.getByTestId('fill-dialog');
  await expect(dialog.getByTestId('fill-level').first()).toContainText(
    '16 matières, total des coefficients 24,5',
  );
  await expect(dialog.getByTestId('fill-preview')).toHaveCount(1);
  await dialog.getByTestId('fill-level').filter({ hasText: '1B' }).getByRole('checkbox').click();
  await expect(dialog.getByTestId('fill-submit')).toHaveText('Remplir 2 niveaux');
  await expect(dialog.getByTestId('fill-submit')).toBeInViewport({ ratio: 1 });
  await noViolations(page);
  await dialog.getByTestId('fill-submit').click();
  await expect(level(page, '7B')).toContainText('16 matières · total des coefficients 24,5');
  await expect(level(page, '7B')).toContainText('Complet');
  await expect(level(page, '1B')).toContainText('À compléter : 9 coefficients');
  await expect(level(page, '8B')).toContainText('Vide');
  await noViolations(page);
});

test('AC-4, AC-7: change, reorder and save; the bar stays in sight; the error leads to its field', async ({
  page,
}) => {
  await filled();
  await login(page, DIRECTOR_A1, LEVEL);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('7ème année de base');
  await expect(coefficient(page, 'Anglais')).toHaveValue('1,5');
  await expect(coefficient(page, 'Anglais')).toBeEnabled();
  await expect(page.getByTestId('est-tab-subjects')).toHaveCount(0);

  await coefficient(page, 'Anglais').fill('25');
  await expect(page.getByTestId('unsaved-bar')).toBeInViewport({ ratio: 1 });
  await expect(line(page, 'Anglais')).toContainText('Un nombre de 0,01 à 20');
  await coefficient(page, 'Éducation physique').scrollIntoViewIfNeeded();
  await page.getByTestId('fix-link').click();
  await expect(coefficient(page, 'Anglais')).toBeFocused();
  await expect(coefficient(page, 'Anglais')).toBeInViewport({ ratio: 1 });
  await noViolations(page);

  await coefficient(page, 'Anglais').fill('2');
  await line(page, 'Anglais').getByTestId('subject-up').click();
  await expect(line(page, 'Anglais').getByTestId('subject-up')).toBeFocused();
  await expect(page.getByTestId('unsaved-bar')).toContainText('2 changements non enregistrés');
  await expect(page.getByTestId('fact-total')).toContainText('25');
  await page.getByTestId('level-subjects-save').click();
  await expect(page.getByTestId('level-subjects-saved')).toBeVisible();
  await expect(page.getByTestId('unsaved-bar')).toHaveCount(0);

  await page.reload();
  await expect(page.getByTestId('level-subject').nth(1)).toContainText('Anglais');
  await expect(coefficient(page, 'Anglais')).toHaveValue('2');
});

test('AC-5, AC-6: a subject of the school is created, then renamed everywhere', async ({
  page,
}) => {
  await filled();
  await login(page, OWNER, LEVEL);
  await openDialog(page, 'add-subject', 'add-subject-dialog');
  const dialog = page.getByTestId('add-subject-dialog');
  await expect(dialog).toContainText('Toutes les matières de l’école sont déjà dans ce niveau.');
  await dialog.getByTestId('add-subject-search').fill('Robotique');
  await dialog.getByTestId('add-subject-new').click();
  await dialog.getByLabel('Nom en arabe').fill('الإعلامية');
  await dialog.getByTestId('add-subject-submit').click();
  await expect(dialog.getByText('Ce nom existe déjà dans l’école.')).toBeVisible();
  await noViolations(page);
  await dialog.getByLabel('Nom en arabe').fill('الروبوتيك');
  await dialog.getByRole('checkbox').click();
  await dialog.getByTestId('add-subject-submit').click();
  await expect(line(page, 'Robotique')).toContainText('Ne compte pas');
  await page.getByTestId('level-subjects-save').click();
  await expect(page.getByTestId('level-subjects-saved')).toBeVisible();

  await line(page, 'Robotique').getByTestId('subject-rename').click();
  const rename = page.getByTestId('rename-subject-dialog');
  await rename.getByLabel('Nom en français').fill('Robotique et code');
  await rename.getByTestId('rename-subject-submit').click();
  await expect(line(page, 'Robotique et code')).toBeVisible();
  await page.reload();
  await expect(line(page, 'Robotique et code')).toBeVisible();
});

test('AC-11: a subject that a teacher has leaves the level after the names', async ({ page }) => {
  await filled();
  await login(page, OWNER, LEVEL);
  await expect(line(page, 'Mathématiques').getByTestId('subject-remove')).toBeEnabled();
  await line(page, 'Mathématiques').getByTestId('subject-remove').click();
  const question = page.getByTestId('withdraw-dialog');
  await expect(question.getByTestId('withdraw-teachers')).toHaveText('Karim Haddad (7B1)');
  await noViolations(page);
  await question.getByTestId('withdraw-dialog-confirm').click();
  await expect(line(page, 'Mathématiques')).toContainText('Retirée à l’enregistrement');
  await page.getByTestId('level-subjects-save').click();
  await expect(line(page, 'Mathématiques')).toHaveCount(0);

  await page.goto(TEACHER_PAGE);
  await expect(page.getByTestId('teacher-class').filter({ hasText: '7B1' })).toContainText(
    'Matière à préciser',
  );
});

test('AC-10: two people on the same level; leaving with something typed asks first', async ({
  page,
  browser,
}) => {
  await filled();
  await login(page, OWNER, LEVEL);
  const other = await (await browser.newContext()).newPage();
  await login(other, DIRECTOR_A1, LEVEL);
  await expect(coefficient(other, 'Arabe')).toBeEnabled();
  await coefficient(other, 'Arabe').fill('5');
  await other.getByTestId('level-subjects-save').click();
  await expect(other.getByTestId('level-subjects-saved')).toBeVisible();
  await other.context().close();

  await coefficient(page, 'Arabe').fill('3');
  await page.getByTestId('level-subjects-save').click();
  const conflict = page.getByTestId('conflict-dialog');
  await expect(conflict.getByTestId('conflict-row')).toHaveText(/Arabe\s*5\s*3/);
  await noViolations(page);
  await conflict.getByTestId('conflict-mine').click();
  await expect(coefficient(page, 'Arabe')).toHaveValue('3');

  await page.getByTestId('level-subjects-back').click();
  await page.getByTestId('leave-page-stay').click();
  await page.getByTestId('level-subjects-save').click();
  await expect(page.getByTestId('level-subjects-saved')).toBeVisible();
  await page.getByTestId('level-subjects-back').click();
  await expect(level(page, '7B')).toContainText('total des coefficients 23,5');
});

test('AC-13 to AC-19: what a teacher gives, in two classes, then on the page of the class', async ({
  page,
}) => {
  test.slow(); // two pages and three accessibility scans: closing the trace alone can take 30 s
  await filled([]);
  await login(page, OWNER, TEACHER_PAGE);
  await openDialog(page, 'teacher-classes-add', 'choose-classes-dialog');
  const classes = page.getByTestId('choose-classes-dialog');
  await classes
    .getByTestId('choose-class')
    .filter({ hasText: '7B2' })
    .getByRole('checkbox')
    .click();
  await classes.getByTestId('choose-classes-submit').click();

  // One class given: its subjects are the next question.
  const dialog = page.getByTestId('choose-subjects-dialog');
  await expect(dialog.getByTestId('choose-subject')).toHaveCount(16);
  for (const name of ['Mathématiques', 'Informatique'])
    await dialog
      .getByTestId('choose-subject')
      .filter({ hasText: name })
      .getByRole('checkbox')
      .click();
  await dialog.getByTestId('choose-also').filter({ hasText: '7B1' }).getByRole('checkbox').click();
  await expect(dialog.getByTestId('choose-subjects-submit')).toBeInViewport({ ratio: 1 });
  await noViolations(page);
  await dialog.getByTestId('choose-subjects-submit').click();
  const lines = page.getByTestId('teacher-class');
  for (const name of ['7B1', '7B2'])
    await expect(lines.filter({ hasText: name })).toContainText('MathématiquesInformatique');
  await expect(lines.filter({ hasText: '5B1' })).toContainText('Matière à préciser');
  await noViolations(page);

  await page.goto(CLASS_PAGE);
  await expect(page.getByTestId('class-subject')).toHaveCount(16);
  await expect(page.getByTestId('class-subject').filter({ hasText: 'Informatique' })).toContainText(
    'Karim Haddad',
  );
  await expect(page.getByText('14 matières n’ont pas encore d’enseignant.')).toBeVisible();
  await noViolations(page);
});

test('a level without subjects: the window leads to them', async ({ page }) => {
  await login(page, OWNER, TEACHER_PAGE);
  const choose = page
    .getByTestId('teacher-class')
    .filter({ hasText: '7B1' })
    .getByTestId('teacher-class-choose');
  await openDialog(page, choose, 'choose-subjects-dialog');
  await page.getByTestId('choose-subjects-level').click();
  await expect(page).toHaveURL(LEVEL);
  await expect(page.getByTestId('level-subjects-empty')).toBeVisible();
  await noViolations(page);
});

test('AC-19, AC-21: the office reads who teaches what; "Matières" is closed to it', async ({
  page,
}) => {
  await filled();
  await login(page, SECRETARY, CLASS_PAGE);
  await expect(page.getByTestId('class-subject')).toHaveCount(16);
  await expect(page.getByTestId('class-subjects').getByRole('link')).toHaveCount(0);
  await page.goto(SUBJECTS);
  await expect(page).toHaveURL(/\/fr\/forbidden/);
});

test('AC-21, AC-24: another school for a director; a suspended organization reads only', async ({
  page,
}) => {
  await filled();
  await login(page, DIRECTOR_A1, `/fr/settings/establishments/${EST_A2}/subjects`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page introuvable');
  await stub('/__stub/organizations/status', { organizationId: ORG_A, status: 'SUSPENDED' });
  await page.goto(LEVEL);
  await expect(page.getByTestId('subjects-read-only')).toContainText('suspendue');
  await expect(page.getByTestId('subject-coefficient')).toHaveCount(0);
  await expect(line(page, 'Anglais')).toContainText('1,5');
  await page.goto(SUBJECTS);
  await expect(page.getByTestId('subjects-read-only')).toBeVisible();
  await expect(page.getByTestId('subjects-fill')).toHaveCount(0);
  await noViolations(page);
});

test('the page that does not load says so', async ({ page }) => {
  await stub('/__stub/fail', {
    method: 'GET',
    path: `/api/v1/establishments/${EST_A1}/academic-years/${YEAR}/level-subjects`,
    status: 503,
    code: 'server.error',
  });
  await login(page, OWNER, SUBJECTS);
  await expect(page.getByTestId('subjects-error')).toContainText('n’ont pas pu être chargées');
  await expect(page.getByTestId('retry')).toBeEnabled();
  await noViolations(page);
});

test('ar: a level, from right to left', async ({ page }) => {
  await filled();
  await login(page, OWNER, ar(LEVEL));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('السنة السابعة أساسي');
  await expect(coefficient(page, 'الإنجليزية')).toBeEnabled();
  await coefficient(page, 'الإنجليزية').fill('2');
  await expect(page.getByTestId('unsaved-bar')).toContainText('تغيير واحد غير محفوظ');
  await noViolations(page);
});

test('ar: the usual list and the page of a class', async ({ page }) => {
  await filled();
  await login(page, OWNER, ar(SUBJECTS));
  await expect(level(page, '7B')).toContainText('مجموع الضوارب 24,5');
  await openDialog(page, 'subjects-fill', 'fill-dialog');
  await noViolations(page);
  await page.goto(ar(CLASS_PAGE));
  await expect(page.getByTestId('class-subject').first()).toContainText('العربية');
  await noViolations(page);
});

test.describe('on a phone of 360 px (AC-25)', () => {
  test.use({ viewport: { width: 360, height: 740 } });

  for (const locale of ['fr', 'ar'] as const) {
    const at = (path: string) => (locale === 'ar' ? ar(path) : path);

    test(`${locale}: the director fills in and changes a level`, async ({ page }) => {
      await filled();
      await login(page, DIRECTOR_A1, at(SUBJECTS));
      await expect(page.getByTestId('subjects-fill')).toBeEnabled();
      await fits(page, 360);
      await noViolations(page);
      await page.goto(at(LEVEL));
      const first = page.getByTestId('subject-coefficient').first();
      await expect(first).toBeEnabled();
      await first.fill('25');
      await expect(page.getByTestId('unsaved-bar')).toBeInViewport({ ratio: 1 });
      await expect(page.getByTestId('level-subject').first()).toContainText('0,01');
      await fits(page, 360);
      await noViolations(page);
      for (const id of ['subject-up', 'subject-down', 'subject-remove', 'subject-coefficient']) {
        const box = await page.getByTestId(id).nth(1).boundingBox();
        expect(box?.height, id).toBeGreaterThanOrEqual(44);
      }
    });

    test(`${locale}: subjects of a teacher, buttons always in sight`, async ({ page }) => {
      await filled();
      await login(page, DIRECTOR_A1, at(TEACHER_PAGE));
      await expect(page.getByTestId('access-remove')).toBeEnabled();
      await fits(page, 360);
      await noViolations(page);
      await openDialog(
        page,
        page
          .getByTestId('teacher-class')
          .filter({ hasText: '7B1' })
          .getByTestId('teacher-class-choose'),
        'choose-subjects-dialog',
      );
      await expect(page.getByTestId('choose-subject')).toHaveCount(16);
      await expect(page.getByTestId('choose-subjects-submit')).toBeInViewport({ ratio: 1 });
      await noViolations(page);
      await page.goto(at(CLASS_PAGE));
      await expect(page.getByTestId('class-subject')).toHaveCount(16);
      await fits(page, 360);
      await noViolations(page);
    });

    test(`${locale}: the teacher sees their subjects (AC-20)`, async ({ page }) => {
      await filled(['Mathématiques', 'Informatique']);
      await login(page, TEACHER, at('/fr'));
      const card = page.getByTestId('my-class-card').filter({ hasText: '7B1' });
      await expect(card.getByTestId('my-subjects')).toHaveText(
        locale === 'ar' ? 'الرياضيات، الإعلامية' : 'Mathématiques, Informatique',
      );
      await fits(page, 360);
      await noViolations(page);
      await card.click();
      await expect(page.getByTestId('my-pupil')).toHaveCount(2);
      await expect(page.getByTestId('my-class').getByTestId('my-subjects')).toBeVisible();
      await expect(page.getByTestId('my-class')).not.toContainText('Coefficient');
      await fits(page, 360);
      await noViolations(page);
    });
  }
});
