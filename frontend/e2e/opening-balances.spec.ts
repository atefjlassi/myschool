import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { choose, login, settled, stub } from './helpers';
import { E1, YEAR } from './payments-helpers';
import { ACCOUNTANT_E1, DIRECTOR_E1, OWNER } from './students-helpers';

// F-110 on the stub (e2e/stub/opening-balances.mjs): 8 students are enrolled in E1. The amounts of the other
// pages are tested in the backend.
const PAGE = `/fr/fee-plan/opening-balances?establishment=${E1}`;

// Each one goes through several pages, with checks of accessibility.
test.describe.configure({ timeout: 90_000 });

test.beforeEach(async () => {
  await stub('/__stub/reset', {});
});

const plan = (status: 'DRAFT' | 'ACTIVE') =>
  stub('/__stub/fee-plan', { establishmentId: E1, academicYearId: YEAR, status });

async function accessible(page: Page) {
  const wide = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(wide).toBeLessThanOrEqual(0);
  await settled(page);
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes[0].target}`)).toEqual([]);
}

async function send(page: Page, name = 'soldes.xlsx') {
  await expect(page.getByTestId('opening-file')).toBeEnabled();
  await page
    .getByTestId('opening-file')
    .setInputFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from('PK') });
  await page.getByTestId('opening-read').click();
}

test('AC-5, AC-14, AC-33: the two questions', async ({ page }) => {
  await plan('DRAFT');
  await login(page, DIRECTOR_E1, PAGE);
  await expect(page.getByTestId('opening-closed')).toContainText('Activez d’abord les tarifs');

  await page.goto(`/fr/fee-plan/activate?establishment=${E1}&year=${YEAR}`);
  await expect(page.getByTestId('activate-save')).toBeEnabled();
  await page.getByTestId('activate-save').click();
  await expect(page.getByTestId('since-missing')).toBeVisible();
  await page.getByTestId('since-NOW').click();
  await choose(page.getByTestId('since-month'), '2027-02');
  await expect(page.getByTestId('activate-alreadyLate')).toContainText('0,000');
  await accessible(page);
  await page.getByTestId('activate-save').click();

  await expect(page.getByTestId('activate-before')).toContainText('Et avant février');
  await accessible(page);
  await page.getByTestId('before-hand').click();
  await expect(page.getByTestId('opening-page')).toContainText('avant février 2027');
});

test('AC-1, AC-2, AC-6, AC-13: by hand, then on the page of the student', async ({ page }) => {
  await plan('ACTIVE');
  await login(page, DIRECTOR_E1, PAGE);
  const line = page.getByTestId('opening-line').first();
  const name = await line.getByRole('link').textContent();
  await line.getByTestId('opening-owed').fill('560');
  await expect(line.getByTestId('opening-gives')).toContainText('à payer en premier');
  await accessible(page);
  await page.getByTestId('opening-save').click();
  await expect(page.getByTestId('opening-saved')).toContainText('1 solde enregistré');
  await expect(line.getByTestId('opening-gives')).toContainText('Enregistré le');
  await expect(page.getByTestId('opening-changes')).toHaveText('Aucune modification');

  await page.getByTestId('opening-history').click();
  await expect(page.getByTestId('opening-change')).toContainText(name!);
  await page.keyboard.press('Escape');

  // On the page of the student.
  await line.getByRole('link').click();
  await expect(page).toHaveURL(/\/students\//);
  await page.goto(`${page.url().split('?')[0]}?tab=fees`);
  await expect(page.getByTestId('opening-balance')).toContainText('Solde d’ouverture');
  await page.getByTestId('opening-balance-edit').click();
  await expect(page.getByTestId('opening-page')).toBeVisible();
});

test('AC-13: leaving with something typed asks first', async ({ page }) => {
  await plan('ACTIVE');
  await login(page, DIRECTOR_E1, '/fr/fee-plan');
  await page.getByTestId('fee-plan-opening').click();
  const field = page.getByTestId('opening-ahead').first();
  await expect(field).toBeEnabled();
  await field.fill('280');
  await page.getByTestId('opening-back').click();
  await page.getByTestId('leave-page-stay').click();
  await expect(field).toHaveValue('280');
  await page.getByTestId('opening-back').click();
  await page.getByTestId('leave-page-confirm').click();
  await expect(page.getByTestId('fee-plan-page')).toBeVisible();
});

test('AC-23 to AC-31: the Excel file', async ({ page }) => {
  await plan('ACTIVE');
  await login(page, OWNER, PAGE);
  await page.getByTestId('opening-file-link').click();
  await expect(page.getByTestId('opening-download')).toBeEnabled();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('opening-download').click(),
  ]);
  expect(download.suggestedFilename()).toBe('soldes-ouverture.xlsx');
  await accessible(page);

  await send(page, 'autre-mois.xlsx');
  await expect(page.getByTestId('opening-file-error')).toContainText('un autre premier mois');
  await send(page);
  await expect(page.getByTestId('opening-check')).toBeVisible();
  await accessible(page);

  await page.getByTestId('opening-file-save').click();
  await expect(page.getByTestId('opening-todos')).toContainText('3 choses à faire');
  await page.getByTestId('opening-cell-2026-12').fill('280');
  // A refresh keeps the corrections.
  await page.reload();
  await expect(page.getByTestId('opening-n-open')).toHaveText('2');
  await page.locator('[data-line="7"]').getByTestId('opening-leave-out').click();
  await page.getByTestId('opening-answer-NOTHING_PAID').click();
  await expect(page.getByTestId('opening-n-open')).toHaveText('0');
  await page.getByTestId('opening-file-save').click();
  await expect(page.getByTestId('opening-file-saved')).toContainText('3 soldes sont enregistrés');
  await expect(page.getByTestId('opening-left-line')).toContainText('Hamdi Farah');
  await accessible(page);

  // The same file again changes nothing.
  await page.getByTestId('opening-go-page').click();
  await page.getByTestId('opening-file-link').click();
  await send(page);
  await expect(page.getByTestId('opening-group-existing')).toBeVisible();
});

test('AC-18: SECRETARY and ACCOUNTANT cannot open it', async ({ page }) => {
  await plan('ACTIVE');
  await login(page, ACCOUNTANT_E1, PAGE);
  await expect(page.getByTestId('opening-restricted')).toBeVisible();
  await page.goto('/fr/fee-plan');
  await expect(page.getByTestId('fee-plan-page')).toBeVisible();
  await expect(page.getByTestId('fee-plan-opening')).toHaveCount(0);
});

test('AC-21: in Arabic, on a phone', async ({ page }) => {
  await plan('ACTIVE');
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, DIRECTOR_E1, PAGE.replace('/fr/', '/ar/'));
  await expect(page.getByTestId('opening-title')).toHaveText('الرصيد الافتتاحي');
  await page.getByTestId('opening-ahead').first().fill('560');
  await expect(page.getByTestId('opening-gives').first()).toContainText('مدفوع');
  await accessible(page);
  const save = await page.getByTestId('opening-save').boundingBox();
  expect(save!.y + save!.height).toBeLessThanOrEqual(844);
  await page.getByTestId('opening-save').click();
  await expect(page.getByTestId('opening-saved')).toBeVisible();

  await page.goto(`/ar/fee-plan/opening-balances/file?establishment=${E1}`);
  await send(page);
  await expect(page.getByTestId('opening-check')).toBeVisible();
  await accessible(page);
});
