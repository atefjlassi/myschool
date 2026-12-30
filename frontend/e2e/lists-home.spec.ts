import { expect, type Page, test } from '@playwright/test';
import { choose, expectChoice, login, openFilters, stub } from './helpers';
import { ACCOUNTANT_E1, OWNER, SECRETARY_E1 } from './students-helpers';

// F-102 AC-19a…AC-20b and AC-37 (docs/design/ui-redesign, step 3) on the stub.
test.beforeEach(async () => {
  await stub('/__stub/reset', {});
});

test('AC-19a/AC-19b: tabs with totals, filters as chips, all kept in the URL', async ({ page }) => {
  await login(page, SECRETARY_E1, '/fr/students');
  await expect(page.getByTestId('tab-ACTIVE-count')).toHaveText('10');
  await expect(page.getByTestId('tab-INCOMPLETE-count')).toHaveText('2');
  await expect(page.getByTestId('tab-ARCHIVED-count')).toHaveText('2');
  await expect(page.getByTestId('tab-ALL-count')).toHaveText('12');

  await page.getByTestId('tab-INCOMPLETE').click();
  await expect(page).toHaveURL('/fr/students?status=INCOMPLETE');
  await expect(page.getByTestId('student-row')).toHaveCount(2);
  const salma = page.getByTestId('student-row').filter({ hasText: '00007' });
  await expect(salma.getByTestId('badge-incomplete')).toContainText('Date de naissance manquante');
  await expect(salma.getByTestId('student-age')).toHaveText('—');

  // Filters keep the tab; the totals follow them.
  await openFilters(page);
  await choose(page.getByTestId('students-gender'), { label: 'Fille' });
  await expect(page).toHaveURL(/status=INCOMPLETE&gender=FEMALE/);
  await expect(page.getByTestId('student-row')).toHaveCount(1);
  await expect(page.getByTestId('tab-INCOMPLETE-count')).toHaveText('1');

  // No birth date: never in an age group.
  await choose(page.getByTestId('students-age'), '6-11');
  await expect(page.getByTestId('students-no-result')).toBeVisible();
  await page.getByTestId('chip-age').click();
  await expect(page.getByTestId('student-row')).toHaveCount(1);
  await page.getByTestId('chips-clear').click();
  await expect(page).toHaveURL('/fr/students?status=INCOMPLETE');
  await expect(page.getByTestId('filter-chips')).toHaveCount(0);
  await expectChoice(page.getByTestId('students-gender'), '');
});

test('"Effacer la recherche" also empties the search box', async ({ page }) => {
  await login(page, SECRETARY_E1, '/fr/students');
  await page.getByTestId('students-search').fill('Zzzz');
  await page.getByTestId('clear-search').click();
  await expect(page).toHaveURL('/fr/students');
  await expect(page.getByTestId('students-search')).toHaveValue('');
  await expect(page.getByTestId('student-row')).toHaveCount(10);
});

/** Answers `path` late, prefetch included: the list stays on screen while the next page loads. */
async function slow(page: Page, path: string) {
  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      await new Promise((done) => setTimeout(done, 1_000));
      await route.continue();
    },
  );
}

test('BUG-003: a link clicked right after typing wins over the search', async ({ page }) => {
  await login(page, SECRETARY_E1, '/fr');
  await slow(page, '/fr/families');
  await page.getByTestId('app-sidebar').getByTestId('nav-students').click();
  await page.getByTestId('students-search').fill('Trabelsi');
  await page.getByTestId('students-families').click();
  await expect(page.getByTestId('families-search')).toBeEnabled();
  // Longer than the debounce: nothing may bring the student list back.
  await page.waitForTimeout(500);
  await expect(page).toHaveURL('/fr/families');

  // Same component on the family list; a row opens its page without a link.
  const row = page.getByTestId('family-row').filter({ hasText: 'Famille Sassi' });
  await expect(row).toHaveCount(1);
  await slow(
    page,
    new URL((await row.getByRole('link').first().getAttribute('href'))!, page.url()).pathname,
  );
  await page.getByTestId('families-search').fill('Trabelsi');
  await row.getByRole('cell').last().click();
  await expect(page.getByTestId('family-title')).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page).toHaveURL(/\/fr\/families\/[^/?]+$/);

  // Back: the list opens without the search that was never sent.
  await page.goBack();
  await expect(page).toHaveURL('/fr/families');
  await expect(page.getByTestId('families-search')).toHaveValue('');
});

test('BUG-003: a tab clicked right after typing opens, then the search applies to it', async ({
  page,
}) => {
  await login(page, SECRETARY_E1, '/fr/students');
  await expect(page.getByTestId('students-search')).toBeEnabled();
  await slow(page, '/fr/students');
  await page.getByTestId('students-search').fill('Trabelsi');
  await page.getByTestId('tab-ALL').click();
  await expect(page).toHaveURL('/fr/students?status=ALL&q=Trabelsi');
  await expect(page.getByTestId('students-search')).toHaveValue('Trabelsi');
});

test('AC-20a/AC-20b: families by tab, found by a child, children linked', async ({ page }) => {
  await login(page, SECRETARY_E1, '/fr/families');
  await expect(page.getByTestId('tab-WITH_ACTIVE_STUDENTS-count')).toHaveText('7');
  await expect(page.getByTestId('tab-WITHOUT_ACTIVE_STUDENT-count')).toHaveText('2');

  // Amine is in E2: counted, not named, not searchable (AC-28).
  const benSalah = page.getByTestId('family-row').filter({ hasText: 'Famille Ben Salah' });
  await expect(benSalah.getByTestId('family-elsewhere').last()).toHaveText(
    '+ 1 dans un autre établissement',
  );
  await expect(benSalah).not.toContainText('Amine');
  await page.getByTestId('families-search').fill('Amine');
  await expect(page.getByTestId('families-no-result')).toBeVisible();

  await page.getByTestId('families-search').fill('Mariem');
  await expect(page.getByTestId('family-row')).toHaveCount(1);
  await page.getByTestId('family-children').getByRole('link', { name: 'Mariem' }).click();
  await expect(page.getByTestId('student-title')).toContainText('Mariem Ben Salah');

  await page.goto('/fr/families?filter=WITHOUT_ACTIVE_STUDENT');
  await expect(page.getByTestId('family-row')).toHaveCount(2);
});

test('AC-37: home of the owner — figures, search, latest registrations, files to complete', async ({
  page,
}) => {
  await login(page, OWNER, '/fr');
  await expect(page.getByTestId('home-count-students')).toHaveText('12');
  await expect(page.getByTestId('home-count-incomplete')).toHaveText('2');
  await expect(page.getByTestId('home-latest-row')).toHaveCount(5);
  await expect(page.getByTestId('home-incomplete-row')).toHaveCount(2);
  await expect(page.getByTestId('home-new')).toBeVisible();

  await page.getByTestId('home-search').fill('Yassine');
  await page.getByTestId('home-search-submit').click();
  await expect(page).toHaveURL(/\/fr\/students\?status=ALL&q=Yassine/);
  await expect(page.getByTestId('student-row')).toHaveCount(1);
  await expect(page.getByTestId('students-search')).toHaveValue('Yassine');
});

test('AC-37: the accountant sees the figures of E1 and no registration (AR)', async ({ page }) => {
  await login(page, ACCOUNTANT_E1, '/ar');
  await expect(page.getByTestId('home-count-students')).toHaveText('10');
  await expect(page.getByTestId('home-new')).toHaveCount(0);
  await page.getByTestId('home-incomplete').getByRole('link').last().click();
  await expect(page).toHaveURL('/ar/students?status=INCOMPLETE');
  await expect(page.getByTestId('student-row')).toHaveCount(2);
});

test('AC-37: one part failing leaves the rest of the home page', async ({ page }) => {
  await stub('/__stub/fail', {
    method: 'GET',
    path: '/api/v1/families',
    status: 500,
    code: 'internal.error',
  });
  await login(page, OWNER, '/fr');
  await expect(page.getByTestId('home-error')).toBeVisible();
  await expect(page.getByTestId('home-count-families')).toHaveText('—');
  await expect(page.getByTestId('home-count-students')).toHaveText('12');
});

test.describe('375 px', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('home and lists do not scroll sideways', async ({ page }) => {
    await login(page, OWNER, '/fr');
    for (const [path, ready] of [
      ['/fr', 'home-latest'],
      ['/fr/students', 'students-table'],
      ['/fr/families', 'families-table'],
      ['/ar/students?status=INCOMPLETE', 'students-table'],
    ]) {
      await page.goto(path);
      await expect(page.getByTestId(ready)).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
        path,
      ).toBeLessThanOrEqual(375);
    }
  });
});
