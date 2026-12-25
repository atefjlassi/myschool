import AxeBuilder from '@axe-core/playwright';
import { expect, type Locator, test } from '@playwright/test';
import { login, stub } from './helpers';
import {
  daysAgo,
  E1,
  E2,
  expectText,
  FAMILY_FERCHICHI,
  seed,
  seedSchool,
  switchUser,
  YEAR,
  settled,
} from './payments-helpers';
import {
  DIRECTOR_E1,
  FAMILY_BEN_SALAH,
  openDialog,
  openMore,
  OWNER,
  SECRETARY_E1,
  YASSINE,
} from './students-helpers';

// F-105 screens 8a to 8d: what the payments change on the screens of the students and the fees.
// Yassine is 280 a month, his sister Mariem 252 and the canteen. No trace: see payments-phone.
test.use({ trace: 'off' });
test.beforeEach(seedSchool);

const fees = (locale = 'fr') => `/${locale}/students/${YASSINE}?tab=fees`;
const family = (locale = 'fr') => `/${locale}/families/${FAMILY_BEN_SALAH}`;
/** Everything of the family is paid: 6 430,000. */
const payAll = () =>
  seed({
    familyId: FAMILY_BEN_SALAH,
    username: SECRETARY_E1,
    means: [{ method: 'CASH', amount: '6430.000' }],
    at: daysAgo(3),
  });
/** Times the server read "À vérifier". */
const reviewLoads = async () =>
  ((await stub('/__stub/stats')) as { feeReviews: number }).feeReviews;
/** Body of the last archive. */
const archived = async () =>
  ((await stub('/__stub/moves')) as { archive: Record<string, unknown> }).archive;

test('archive with release: the months paid become credit, used from the family page (AC-24, AC-25, AC-30)', async ({
  page,
}) => {
  // Everything but the last 520,000: something is left for the credit.
  await seed({
    familyId: FAMILY_BEN_SALAH,
    username: SECRETARY_E1,
    means: [{ method: 'CASH', amount: '5910.000' }],
    at: daysAgo(3),
  });
  await login(page, DIRECTOR_E1, fees());
  await expectText(page.getByTestId('fees-balance-covered'), '0,000');
  await expect(page.getByTestId('fees-past')).not.toHaveAttribute('open', '');
  await openMore(page, 'action-archive');
  await expect(page.getByTestId('paid-LATER')).toBeChecked();
  await expectText(page.getByTestId('paid-months-list'), /^janvier \(280,000\), février/);
  await expectText(page.getByTestId('effect-credit'), '0,000 sans changement');
  await page.getByTestId('paid-RELEASE').check();
  // January to May, and what was paid of June.
  await expectText(page.getByTestId('effect-credit'), /^0,000 → 1 \d{3},000$/);
  await page.getByTestId('archive-reason-LEFT').check();
  await page.getByTestId('archive-confirm').click();
  await expect(page.getByTestId('archived-banner')).toBeVisible();
  expect(await archived()).toMatchObject({ paidInstallmentsChoice: 'RELEASE' });

  await page.getByTestId('tab-fees').click();
  await page.getByTestId('student-family-page').click();
  await expect(page.getByTestId('family-credit')).toContainText('Avoir :');
  const left = page.getByTestId('family-balance-left');
  await expect(left).not.toHaveText('0,000');
  await openDialog(page, 'credit-use', 'use-credit');
  await expectText(page.getByTestId('effect-left'), /→ 0,000$/);
  await page.getByTestId('use-credit-save').click();
  await expect(page.getByTestId('use-credit')).toHaveCount(0);
  await expectText(left, '0,000');
  // Nothing left to pay: the rest can only be refunded.
  await expect(page.getByTestId('credit-use')).toHaveCount(0);
  await expect(page.getByTestId('credit-refund')).toBeVisible();
  await expect(page.getByTestId('family-payment')).toHaveCount(1);
  // Decided in the dialog: nothing to verify.
  await page.goto('/fr/fee-reviews');
  await expect(page.getByTestId('reviews-empty')).toBeVisible();
});

test('a secretary archives: the direction decides in "À vérifier", keeps, then releases (AC-31)', async ({
  page,
}) => {
  await payAll();
  await login(page, SECRETARY_E1, fees());
  await openMore(page, 'action-archive');
  await expect(page.getByTestId('paid-months-direction')).toContainText('La direction décidera');
  await expect(page.getByTestId('paid-RELEASE')).toHaveCount(0);
  await page.getByTestId('archive-reason-LEFT').check();
  await page.getByTestId('archive-confirm').click();
  await expect(page.getByTestId('archived-banner')).toBeVisible();
  expect(await archived()).not.toHaveProperty('paidInstallmentsChoice');
  // Still paid.
  await page.getByTestId('tab-fees').click();
  await expectText(page.getByTestId('fees-balance-paid'), '2 950,000');

  await switchUser(page, DIRECTOR_E1, '/fr/fee-reviews');
  const item = page.getByTestId('review-item');
  await expect(item).toHaveAttribute('data-type', 'PAID_AFTER_DEPARTURE');
  await expectText(item.getByTestId('review-paid-months'), /janvier \(280,000\).*1 680,000 DT$/);
  const before = await reviewLoads();
  await item.getByTestId('review-keep').click();
  await expect(page.getByTestId('reviews-empty')).toBeVisible();
  // The answer of the action holds the new list: one load.
  await page.waitForLoadState('networkidle');
  expect(await reviewLoads()).toBe(before + 1);
  await page.getByTestId('review-undo').click();
  await expect(page.getByTestId('review-item')).toHaveCount(1);
  await openDialog(page, 'review-act', 'release-review');
  await expectText(page.getByTestId('effect-credit'), '0,000 → 1 680,000');
  await page.getByTestId('release-review-save').click();
  await expect(page.getByTestId('review-done')).toContainText('C’est fait');
  await expect(page.getByTestId('reviews-empty')).toBeVisible();
  await page.goto(family());
  await expectText(page.getByTestId('family-balance-credit'), '1 680,000');
});

test('"À vérifier": the last item of the last page, once decided, goes back a page (AC-31)', async ({
  page,
}) => {
  for (let i = 0; i < 26; i++) {
    await stub('/__stub/fee-review', {
      type: 'DUE_AFTER_DEPARTURE',
      studentId: YASSINE,
      months: ['2026-11'],
      eventDate: '2026-10-12',
    });
  }
  await login(page, DIRECTOR_E1, '/fr/fee-reviews?page=1');
  await expect(page.getByTestId('review-item')).toHaveCount(1);
  await expect(page.getByTestId('review-keep')).toBeEnabled();
  await page.getByTestId('review-keep').click();
  await expect(page).toHaveURL(/\/fr\/fee-reviews$/);
  await expect(page.getByTestId('review-item')).toHaveCount(25);
  await page.getByTestId('review-keep').first().click();
  await expect(page.getByTestId('review-item')).toHaveCount(24);
});

test('paid by the former family: the credit goes back there, said without a name (AC-35)', async ({
  page,
}) => {
  await payAll();
  await stub('/__stub/change-family', { studentId: YASSINE, familyId: FAMILY_FERCHICHI });
  await login(page, DIRECTOR_E1, fees());
  const january = page.locator('[data-month="2027-01"]');
  await january.locator('summary').click();
  await openDialog(page, january.getByTestId('installment-correct'), 'correct-installment');
  await page.getByTestId('correct-amount').fill('200');
  const other = page.getByTestId('credit-other-family');
  await expectText(other, /^Avoir pour la famille qui a payé.* : 80,000 DT\./);
  await expectText(page.getByTestId('effect-credit'), '0,000 sans changement');
  await page.keyboard.press('Escape');
  await page.getByTestId('leave-confirm').click();
  await openMore(page, 'action-archive');
  await page.getByTestId('paid-RELEASE').check();
  await expectText(other, / : 1 680,000 DT\./);
});

test('a correction below the paid amount makes a credit; paid months stay before the first month (AC-29, AC-33)', async ({
  page,
}) => {
  await payAll();
  await login(page, DIRECTOR_E1, fees());
  await expect(page.getByTestId('installment-correct').first()).toBeAttached();
  const january = page.locator('[data-month="2027-01"]');
  await january.locator('summary').click();
  await expect(january.getByTestId('installment-label').first()).toHaveText('Payé');
  await openDialog(page, january.getByTestId('installment-correct'), 'correct-installment');
  await page.getByTestId('correct-amount').fill('200,5');
  await expectText(page.getByTestId('correct-credit'), '79,500 DT');
  await expectText(page.getByTestId('effect-credit'), '0,000 → 79,500');
  await page.getByTestId('correct-reason').fill('Accord');
  await page.getByTestId('correct-installment-save').click();
  await expectText(page.getByTestId('fees-balance-credit'), '79,500');
  await expectText(january.getByTestId('installment-money'), /^payé 200,500 .* reste 0,000$/);

  await openDialog(page, 'first-month-edit', 'first-month');
  await page.getByTestId('first-month-from').selectOption('2026-11');
  await expect(page.getByTestId('fee-effect-paid')).toHaveText('2');
  await page.getByTestId('first-month-save').click();
  await expect(page.getByTestId('fees-first-month')).toContainText('novembre 2026');
  await expectText(page.getByTestId('fees-balance-paid'), '2 870,500');

  // A new price keeps what is paid (8d).
  await page.goto('/fr/fee-plan');
  const tuition = page.locator('[data-testid=fee-row][data-kind=TUITION]');
  await openDialog(page, tuition.getByTestId('fee-edit'), 'fee-dialog');
  await page.getByLabel('5ème année de base').fill('300');
  await expect(page.getByTestId('effect-paid-kept')).not.toHaveText('0');
});

test('a family in two schools: totals of each, the choice of the school, a former school (AC-2, AC-17, AC-32)', async ({
  page,
}) => {
  await payAll();
  await login(page, OWNER, `/fr/students/${YASSINE}`);
  await openMore(page, 'action-establishment');
  await page.getByTestId('est-new').selectOption(E2);
  await page.getByTestId('paid-RELEASE').check();
  await expectText(page.getByTestId('effect-credit'), '0,000 → 1 680,000');
  await expect(page.getByTestId('establishment-dialog')).toContainText(
    'L’avoir reste dans cet établissement.',
  );
  await page.getByTestId('establishment-confirm').click();
  await expect(page.getByTestId('done-status')).toBeVisible();

  await page.goto(family());
  await expect(page.getByTestId('family-school')).toHaveCount(2);
  await expect(page.getByTestId('family-credit')).toHaveCount(1);
  await expect(page.getByTestId('family-fee-former')).toContainText('École Les Oliviers');
  await openDialog(page, 'family-new-payment', 'pick-establishment');
  await expect(page.getByTestId('pick-establishment-option')).toHaveCount(2);
  await page.getByTestId('pick-establishment-option').first().click();
  await expect(page.getByTestId('new-payment')).toBeVisible();

  // The former school reads its own fees, and may receive a payment.
  await switchUser(page, SECRETARY_E1, `/fr/student-fees/${E1}/${YEAR}/${YASSINE}`);
  await expect(page.getByTestId('former-title')).toBeVisible();
  await expect(page.getByTestId('student-family-page')).toHaveCount(0);
  await page.getByTestId('student-new-payment').click();
  await expect(page.getByTestId('new-payment')).toBeVisible();
});

test('the Historique of the family names a payment (AC-59)', async ({ page }) => {
  await login(page, DIRECTOR_E1, family());
  await page.getByTestId('family-new-payment').click();
  await expect(page.getByTestId('payment-save')).toBeEnabled();
  await page.locator('[data-first]').fill('280');
  await page.getByTestId('payment-save').click();
  await expect(page.getByTestId('payment-saved')).toBeVisible();
  await page.goto(`${family()}?tab=history`);
  await expect(page.getByTestId('history-table')).toContainText('A enregistré un paiement');
  await expect(page.getByTestId('history-table')).not.toContainText('280');
});

test('Arabic, on a phone: fees, dialog, family, "À vérifier" (AC-60)', async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 375, height: 740 });
  const check = async (scope: Locator) => {
    await page.evaluate(() =>
      Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))),
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0);
    for (const button of await scope
      .locator('button:visible, a:visible, summary:visible, label:has(input[type=radio]):visible')
      .all()) {
      const box = await button.boundingBox();
      expect(box!.height, await button.innerText()).toBeGreaterThanOrEqual(43.5);
    }
    await settled(page);
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual(
      [],
    );
  };
  await payAll();
  await login(page, DIRECTOR_E1, fees('ar'));
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByTestId('fees-balance')).toContainText('الرصيد الدائن للعائلة');
  await check(page.getByTestId('student-fees'));
  await openMore(page, 'action-archive');
  await expect(page.getByTestId('effect-credit')).toBeVisible();
  await expect(page.getByTestId('paid-LATER')).toBeChecked();
  await check(page.getByTestId('paid-months'));
  await page.getByTestId('archive-reason-LEFT').check();
  await page.getByTestId('archive-confirm').click();
  await expect(page.getByTestId('archived-banner')).toBeVisible();

  await page.goto('/ar/fee-reviews');
  await expect(page.getByTestId('review-paid')).toHaveText('أقساط مدفوعة مسبقا');
  await check(page.getByTestId('review-item').locator('div').last());
  await openDialog(page, 'review-act', 'release-review');
  await expectText(page.getByTestId('effect-credit'), '0,000 ← 1 680,000');
  await check(page.getByTestId('release-review'));
  await page.getByTestId('release-review-save').click();
  await expect(page.getByTestId('reviews-empty')).toBeVisible();

  await page.goto(family('ar'));
  await expect(page.getByTestId('family-credit')).toBeVisible();
  await check(page.getByTestId('family-money'));
  await openDialog(page, 'credit-refund', 'refund-credit');
  await expect(page.getByTestId('effect-credit')).toBeVisible();
});
