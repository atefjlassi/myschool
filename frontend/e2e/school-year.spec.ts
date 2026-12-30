import { expect, test } from '@playwright/test';
import { login } from './helpers';
import { daysAgo, expectText, newPayment, seed, seedSchool } from './payments-helpers';
import { FAMILY_BEN_SALAH, OWNER, SECRETARY_E1 } from './students-helpers';

// The months of the school year (ADR-0023) and the search of the top bar. The day of the stub is the day
// of the machine: the months are chosen by what they say, not by their name.
test.beforeEach(seedSchool);

test('the months of a family fill in while the amount is typed', async ({ page }) => {
  await seed({
    familyId: FAMILY_BEN_SALAH,
    username: SECRETARY_E1,
    means: [{ method: 'CASH', amount: '1100.000' }],
    at: daysAgo(40),
  });
  await login(page, SECRETARY_E1, newPayment(FAMILY_BEN_SALAH));
  const [yassine, mariem] = [0, 1].map((n) => page.getByTestId('year-strip').nth(n));
  await expectText(yassine.getByRole('listitem').first(), /reste 12,000 sur 12,000/);
  // The form does not take what is typed before the page is ready.
  await expect(page.getByTestId('payment-save')).toBeEnabled();
  await page.locator('[data-first]').pressSequentially('400');
  // 12 + 342, then 46 of the 280 of the next month.
  await expect(yassine.locator('[data-label="PAID"]')).toHaveCount(1);
  await expect(mariem.locator('[data-label="PAID"]')).toHaveCount(1);
  await expectText(yassine.getByRole('listitem').nth(1), /reste 234,000 sur 280,000/);
  await page.locator('[data-first]').fill('');
  await expect(page.getByTestId('payment-year').locator('[data-label="PAID"]')).toHaveCount(0);
});

test('a student is found from any page, with the keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  await login(page, OWNER, '/fr/classes');
  await expect(page.getByTestId('header-search').locator('kbd')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+k');
  await expect(page.getByTestId('header-search-input')).toBeFocused();
  await page.keyboard.type('mariem');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/fr\/students\?status=ALL&q=mariem$/);
  await expect(page.getByTestId('student-row')).toHaveCount(1);
  // The list has its own search: one field, and the shortcut goes there.
  await expect(page.getByTestId('header-search')).toHaveCount(0);
  await expect(page.getByTestId('students-search')).toBeEnabled();
  await page.keyboard.press('ControlOrMeta+k');
  await expect(page.getByTestId('students-search')).toBeFocused();
});

test('every level is on one screen, with its classes', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 940 });
  await login(page, OWNER, '/fr/classes');
  await expect(page.getByTestId('level-9B')).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('level-1B')).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('class-row').filter({ hasText: '5B2' })).toContainText('Complète');
});
