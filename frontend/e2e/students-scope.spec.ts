import { expect, test } from '@playwright/test';
import { choose, login, openFilters, stub } from './helpers';
import {
  ACCOUNTANT_E1,
  AMINE_E2,
  DIRECTOR_E1,
  FAMILY_BEN_SALAH,
  OWNER,
  SECRETARY_E1,
  YASSINE,
} from './students-helpers';

// F-102 scope, read-only and lists (AC-17…AC-20, AC-28, AC-30, AC-36) on the stub.
test.beforeEach(async () => {
  await stub('/__stub/reset', {});
});

test('AC-17/AC-19: a secretary of E1 sees only E1 students, no establishment column', async ({
  page,
}) => {
  await login(page, SECRETARY_E1, '/fr');
  await page.getByTestId('app-sidebar').getByTestId('nav-students').click();
  await expect(page).toHaveURL('/fr/students');
  await expect(page.getByTestId('student-row')).toHaveCount(10); // 12 in E1, 2 archived
  await expect(page.getByTestId('students-table')).not.toContainText('Amine');
  await expect(page.getByTestId('students-establishment')).toHaveCount(0);
  // AC-19: fallback tag for an Arabic-only name, incomplete marker.
  const salma = page.getByTestId('student-row').filter({ hasText: '00007' });
  await expect(salma.getByTestId('name-fallback').first()).toHaveText('en arabe');
  await expect(salma.getByTestId('badge-incomplete')).toBeVisible();
});

test('AC-18: search by name in Arabic, by matricule and by 4 phone digits with spaces', async ({
  page,
}) => {
  await login(page, SECRETARY_E1, '/fr/students');
  const search = page.getByTestId('students-search');
  await search.fill('ي');
  await expect(page.getByTestId('search-min')).toBeVisible();
  await search.fill('ياسين');
  await expect(page).toHaveURL(/q=/);
  await expect(page.getByTestId('student-row')).toHaveCount(1);
  await expect(page.getByTestId('student-matricule')).toHaveText('00001');
  await search.fill('00009');
  await expect(page.getByTestId('student-matricule')).toHaveText('00009');
  await search.fill('00 01 09');
  await expect(page.getByTestId('student-row')).toHaveCount(2); // the Sassi children
  await search.fill('Zzzz');
  await expect(page.getByTestId('students-no-result')).toContainText(
    'Aucun résultat pour « Zzzz »',
  );
});

test('AC-28: another establishment\'s student is "introuvable"; the sibling shows name + establishment', async ({
  page,
}) => {
  await login(page, DIRECTOR_E1, `/fr/students/${AMINE_E2}`);
  await expect(page.getByTestId('student-not-found')).toContainText('Élève introuvable');
  await page.goto(`/fr/families/${FAMILY_BEN_SALAH}`);
  const out = page.getByTestId('family-fee-child').filter({ hasText: 'Amine' });
  await expect(out).toContainText('Amine Ben Salah');
  await expect(out).toContainText('Lycée Les Oliviers');
  await expect(out).not.toContainText('00013');
  await expect(out.locator('a')).toHaveCount(0);
});

test('AC-30: the accountant reads lists and details, no write action; registration is 403', async ({
  page,
}) => {
  await login(page, ACCOUNTANT_E1, '/fr/students');
  await expect(page.getByTestId('badge-read-only')).toBeVisible();
  await expect(page.getByTestId('students-new')).toHaveCount(0);
  await page.goto(`/fr/students/${YASSINE}`);
  await expect(page.getByTestId('student-title')).toBeVisible();
  await expect(page.getByTestId('badge-read-only')).toBeVisible();
  await expect(page.getByTestId('student-edit')).toHaveCount(0);
  await expect(page.getByTestId('student-more')).toHaveCount(0);
  await expect(page.getByTestId('tab-history')).toHaveCount(0);
  await page.goto(`/fr/families/${FAMILY_BEN_SALAH}`);
  await expect(page.getByTestId('guardian-add')).toHaveCount(0);
  await expect(
    page.getByTestId('family-guardians').or(page.getByTestId('guardians-card')),
  ).toContainText('+216 20 000 101');
  await page.goto('/fr/students/new');
  await expect(page).toHaveURL('/fr/forbidden');
});

test('AC-36: the owner sees every establishment and a non-blocking plan-limit notice', async ({
  page,
}) => {
  await stub('/__stub/organizations/plan', {
    organizationId: '0193b1c2-7a00-7000-8000-00000000000a',
    maxStudents: 5,
  });
  await login(page, OWNER, '/fr/students');
  await expect(page.getByTestId('plan-limit')).toContainText(
    'Votre organisation compte 12 élèves actifs, au-delà des 5 prévus',
  );
  await expect(page.getByTestId('students-new')).toBeVisible();
  await expect(page.getByTestId('students-table')).toContainText('Amine');
  await openFilters(page);
  await choose(page.getByTestId('students-establishment'), { label: 'Lycée Les Oliviers' });
  await expect(page.getByTestId('student-row')).toHaveCount(2);
});

test('suspended organization: every role reads only', async ({ page }) => {
  await stub('/__stub/organizations/status', {
    organizationId: '0193b1c2-7a00-7000-8000-00000000000a',
    status: 'SUSPENDED',
  });
  await login(page, DIRECTOR_E1, `/fr/students/${YASSINE}`);
  await expect(page.getByTestId('badge-read-only')).toBeVisible();
  await expect(page.getByTestId('student-edit')).toHaveCount(0);
  await expect(page.getByTestId('tab-history')).toBeVisible(); // VIEW_HISTORY stays
  await page.goto('/fr/students/new');
  await expect(page.getByTestId('registration-suspended')).toContainText(
    'Votre organisation est suspendue',
  );
});

test('AR: the student list in Arabic sorts and shows Arabic names first', async ({ page }) => {
  await login(page, SECRETARY_E1, '/ar/students');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('التلاميذ');
  const adam = page.getByTestId('student-row').filter({ hasText: '00006' });
  await expect(adam.getByTestId('name-fallback').first()).toHaveText('بالفرنسية');
  const yassine = page.getByTestId('student-row').filter({ hasText: '00001' });
  await expect(yassine.getByTestId('student-name')).toHaveAttribute('lang', 'ar');
  await expect(yassine.getByTestId('student-name')).toHaveText('بن صالح ياسين');
});

test('review #6: SECRETARY of E1 and ACCOUNTANT of E2 reads both but registers in E1 only', async ({
  page,
}) => {
  await login(page, 'mixed.a@stub.local', '/fr/students');
  await openFilters(page);
  await expect(page.getByTestId('students-establishment')).toBeVisible(); // 2 establishments read
  await expect(page.getByTestId('students-table')).toContainText('Amine'); // E2, read-only
  await page.getByTestId('students-new').click();
  await expect(page).toHaveURL('/fr/students/new');
  await expect(page.getByTestId('s-establishmentId')).toHaveCount(0);
  await expect(page.getByTestId('s-establishment-text')).toHaveText('École Les Oliviers');
});
