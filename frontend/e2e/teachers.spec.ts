import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { choose, login, ORG_A, settled, stub } from './helpers';
import { DIRECTOR_A1, EST_A1, EST_A2 } from './setup-helpers';
import { openDialog } from './students-helpers';

// F-111 teachers on the stub: Karim Haddad (teacher.a) teaches 5B1 and 7B1 at École Les Oliviers.
const OWNER = 'owner.a@myschool.local';
const SECRETARY = 'secretary.a@stub.local';
const TEACHER = 'teacher.a@myschool.local';
const TEACHER_PAGE = '/fr/settings/staff/0193b1c2-7a00-7000-8000-000000000104';
const CLASS_7B1 = '0193b1c2-7a00-7000-8001-000000000810';
const CLASS_7B2 = '0193b1c2-7a00-7000-8002-000000000810';

test.beforeEach(async () => {
  await stub('/__stub/reset', {});
});

const cards = (page: Page) => page.getByTestId('my-class-card');
const lines = (page: Page) => page.getByTestId('teacher-class');

async function noViolations(page: Page) {
  await settled(page);
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
}

const fits = async (page: Page, width: number) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    width,
  );

test.describe('a teacher on a phone of 360 px (AC-11 to AC-16)', () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test('fr: their classes are the home page, then the pupils of one class', async ({ page }) => {
    await login(page, TEACHER);
    await expect(page.getByTestId('home-welcome')).toBeVisible();
    await expect(page.getByTestId('mobile-nav-trigger')).toHaveCount(0);
    await expect(cards(page)).toHaveCount(2);
    await expect(cards(page).nth(1)).toContainText('7B1');
    await expect(cards(page).nth(1)).toContainText('2 élèves');
    await fits(page, 360);
    await noViolations(page);

    await cards(page).nth(1).click();
    await expect(page).toHaveURL(`/fr/my-classes/${CLASS_7B1}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('7B1');
    await expect(page.getByTestId('my-pupil')).toHaveCount(2);
    await expect(page.getByTestId('my-class-list')).not.toContainText('+216');
    await fits(page, 360);
    await noViolations(page);
    await page.getByTestId('my-class-back').click();
    await expect(page).toHaveURL('/fr');
  });

  test('ar: the same pages, from right to left', async ({ page }) => {
    await login(page, TEACHER, '/ar');
    await expect(page.getByRole('heading', { level: 2 })).toHaveText('أقسامي');
    await fits(page, 360);
    await noViolations(page);
    await cards(page).nth(1).click();
    await expect(page.getByTestId('my-pupil')).toHaveCount(2);
    await fits(page, 360);
    await noViolations(page);
  });

  test('no class yet; the list that does not load says so and can be tried again', async ({
    page,
  }) => {
    await login(page, 'teacher.b@myschool.local');
    await expect(page.getByTestId('my-classes-empty')).toContainText(
      'Votre école doit vous indiquer vos classes.',
    );
    await noViolations(page);

    await page.context().clearCookies();
    await stub('/__stub/fail', {
      method: 'GET',
      path: `/api/v1/my-classes/${CLASS_7B1}`,
      status: 503,
      code: 'server.error',
    });
    await login(page, TEACHER, `/fr/my-classes/${CLASS_7B1}`);
    await expect(page.getByTestId('my-class-error')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('7B1');
    await expect(page.getByTestId('retry')).toBeEnabled();
    await noViolations(page);
  });

  test('the page of a teacher for the director, in Arabic too', async ({ page }) => {
    await login(page, DIRECTOR_A1, TEACHER_PAGE);
    await expect(lines(page)).toHaveCount(2);
    await expect(page.getByTestId('access-remove')).toBeEnabled();
    await fits(page, 360);
    await noViolations(page);
    await openDialog(page, 'teacher-classes-add', 'choose-classes-dialog');
    await expect(page.getByTestId('choose-classes-submit')).toBeInViewport({ ratio: 1 });
    await noViolations(page);
    await page.goto(TEACHER_PAGE.replace('/fr', '/ar'));
    await expect(lines(page)).toHaveCount(2);
    // Before that, the buttons are still fading from the grey of the page that loads.
    await expect(page.getByTestId('access-remove')).toBeEnabled();
    await fits(page, 360);
    await noViolations(page);
  });
});

test('AC-14: another class, and the pages of the office, are closed to a teacher', async ({
  page,
}) => {
  await login(page, TEACHER);
  await expect(page.getByTestId('app-sidebar').getByTestId('nav-myClasses')).toBeVisible();
  await expect(page.getByTestId('app-sidebar').getByRole('link')).toHaveCount(1);
  await page.goto(`/fr/my-classes/${CLASS_7B2}`);
  await expect(page.getByTestId('my-class')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page introuvable');
  for (const path of ['students', 'classes', 'payments', 'settings/staff']) {
    await page.goto(`/fr/${path}`);
    await expect(page).toHaveURL(/\/fr\/forbidden/);
  }
});

test('AC-6, AC-8: the owner adds two classes, then removes one', async ({ page }) => {
  await login(page, OWNER, TEACHER_PAGE);
  await expect(lines(page)).toHaveCount(2);
  await openDialog(page, 'teacher-classes-add', 'choose-classes-dialog');
  const dialog = page.getByTestId('choose-classes-dialog');
  await dialog.getByTestId('choose-classes-submit').click();
  await expect(dialog.getByTestId('choose-classes-error')).toBeInViewport({ ratio: 1 });
  const choice = (name: string) =>
    dialog.getByTestId('choose-class').filter({ hasText: name }).getByRole('checkbox');
  await expect(choice('7B1')).toBeChecked();
  await expect(choice('7B1')).toBeDisabled();
  await choice('7B2').click();
  await choice('8B1').click();
  await expect(dialog.getByTestId('choose-classes-submit')).toHaveText('Ajouter 2 classes');
  await noViolations(page);
  await dialog.getByTestId('choose-classes-submit').click();
  await expect(page.getByTestId('teacher-classes-done')).toContainText('Les 2 classes');
  await expect(lines(page)).toHaveCount(4);

  await lines(page).filter({ hasText: '7B2' }).getByTestId('teacher-class-remove').click();
  const question = page.getByTestId('remove-class-dialog');
  await expect(question).toContainText('Il lui reste 3 classes');
  await question.getByTestId('remove-class-dialog-confirm').click();
  await expect(lines(page)).toHaveCount(3);
});

test('AC-17: stopping the access names the classes that go, and they do not come back', async ({
  page,
}) => {
  await login(page, OWNER, TEACHER_PAGE);
  await openDialog(page, 'member-stop', 'stop-dialog');
  await expect(page.getByTestId('classes-gone')).toContainText(
    'Ses 2 classes sont aussi retirées : 5B1 et 7B1.',
  );
  await noViolations(page);
  await page.getByTestId('stop-dialog-confirm').click();
  await expect(page.getByTestId('member-stopped')).toBeVisible();
  await expect(page.getByTestId('teacher-classes')).toHaveCount(0);

  await openDialog(page, 'member-add', 'access-dialog');
  await page.getByTestId('staff-role-TEACHER').click();
  await choose(page.getByTestId('staff-place'), EST_A1);
  await page.getByTestId('access-submit').click();
  await expect(page.getByTestId('teacher-classes-empty')).toBeVisible();
});

test('AC-1, AC-2, AC-4: inviting a teacher, for one school, on a small laptop', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 640 });
  await login(page, OWNER, '/fr/settings/staff');
  await openDialog(page, 'staff-invite', 'invite-dialog');
  const dialog = page.getByTestId('invite-dialog');
  await expect(dialog.getByTestId('invite-submit')).toBeInViewport({ ratio: 1 });
  await choose(dialog.getByTestId('staff-place'), 'all');
  await dialog.getByTestId('staff-role-TEACHER').click();
  await expect(dialog.getByTestId('invite-other-organization')).toContainText(
    'une deuxième adresse e-mail',
  );
  await dialog.locator('#staff-email').fill('amine@exemple.tn');
  await dialog.getByTestId('invite-submit').click();
  // "Toutes les écoles" went away with the role: a school is asked.
  await expect(dialog.getByText('Choisissez une école.')).toBeVisible();
  await expect(dialog.getByTestId('staff-place')).toBeFocused();
  await expect(dialog.getByTestId('staff-place')).toBeInViewport({ ratio: 1 });
  await expect(dialog.getByRole('heading')).toBeInViewport({ ratio: 1 });
  await noViolations(page);
  await choose(dialog.getByTestId('staff-place'), EST_A2);
  await dialog.getByTestId('invite-submit').click();
  await expect(page.getByTestId('invitation-link')).toBeVisible();
  await page.getByTestId('invitation-link-close').click();
  await choose(page.getByTestId('staff-filter-role'), 'TEACHER');
  await expect(page.getByTestId('staff-table').getByTestId('staff-row')).toHaveCount(2);
});

test('AC-10: the page of a class names its teachers; only who manages the staff has a link', async ({
  page,
}) => {
  const overview = `/fr/classes/${EST_A1}/0193b1c2-7a00-7000-8000-000000000601/${CLASS_7B1}`;
  await login(page, OWNER, overview);
  await page.getByTestId('class-tab-subjects').click();
  await expect(page).toHaveURL(`${overview}?tab=subjects`);
  await expect(page.getByTestId('class-teachers').getByRole('link')).toHaveText('Karim Haddad');
  await noViolations(page);
  await page.context().clearCookies();
  await login(page, SECRETARY, `${overview}?tab=subjects`);
  await expect(page.getByTestId('class-teachers')).toHaveText('Karim Haddad');
  await expect(page.getByTestId('class-teachers').getByRole('link')).toHaveCount(0);
});

test('AC-21: a suspended organization: the teacher reads, the owner changes nothing', async ({
  page,
}) => {
  await stub('/__stub/organizations/status', { organizationId: ORG_A, status: 'SUSPENDED' });
  await login(page, TEACHER);
  await expect(cards(page)).toHaveCount(2);
  await page.context().clearCookies();
  await login(page, OWNER, TEACHER_PAGE);
  await expect(lines(page)).toHaveCount(2);
  await expect(page.getByTestId('teacher-classes-add')).toHaveCount(0);
  await expect(page.getByTestId('teacher-class-remove')).toHaveCount(0);
});
