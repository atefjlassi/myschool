import AxeBuilder from '@axe-core/playwright';
import { expect, type Locator, test } from '@playwright/test';
import { login, settled, stub } from './helpers';
import {
  E1,
  expectText,
  FAMILY_FERCHICHI,
  newPayment,
  prints,
  seedSchool,
  typeCash,
} from './payments-helpers';
import { DIRECTOR_E1, openDialog } from './students-helpers';

// F-105 in Arabic on a phone. No trace: on the loaded Windows box, Playwright 1.65 can hang when it
// closes the browser of a long flow with a trace, after every step passed (seen in older specs too).
test.use({ trace: 'off' });
test.beforeEach(seedSchool);

test('Arabic, on a phone: the whole flow, no sideways scroll, 44 px targets, axe (AC-47, AC-52, AC-60)', async ({
  page,
}) => {
  test.slow(); // seven pages, axe on each
  await page.setViewportSize({ width: 375, height: 740 });
  const fits = async () =>
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0);
  const accessible = async () => {
    await settled(page);
    const { violations } = await new AxeBuilder({ page }).include('#main').analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual(
      [],
    );
  };
  const tall = async (scope: Locator) => {
    for (const button of await scope.locator('button:visible, a:visible').all()) {
      const box = await button.boundingBox();
      expect(box!.height, await button.innerText()).toBeGreaterThanOrEqual(43.5);
    }
  };
  await login(page, DIRECTOR_E1, newPayment(FAMILY_FERCHICHI, 'ar'));
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await typeCash(page, '430');
  await page.getByTestId('add-CHEQUE').click();
  const cheque = page.getByTestId('means-row');
  await cheque.getByLabel('المبلغ').fill('280');
  await cheque.getByLabel('البنك').fill('STB');
  await cheque.getByLabel('العدد').fill('77');
  await cheque.getByLabel('التاريخ').fill('2027-01-05');
  await expectText(cheque.getByTestId('means-cover'), 'يغطي: أكتوبر (ريان 280,000)');
  await fits();
  await tall(page.getByTestId('new-payment'));
  await accessible();
  await page.getByTestId('payment-save').click();
  await expectText(page.getByTestId('saved-title'), 'تم تسجيل الدفع: 710,000 د.ت');
  await fits();
  await accessible();
  await page.getByTestId('print-ar').click();
  await expect(page.getByTestId('receipt-paper').getByRole('img')).toBeVisible();
  await expect(page.getByTestId('receipt-copy')).toHaveText('أول فتح: هذه النسخة الأصلية.');
  await fits();
  // The whole page first, then its real size.
  const paper = page.getByTestId('receipt-paper').getByRole('img');
  expect((await paper.boundingBox())!.width).toBeLessThan(375);
  await page.getByTestId('receipt-zoom').click();
  expect((await paper.boundingBox())!.width).toBe(794);
  await fits();
  await page.getByTestId('receipt-page').getByRole('link').first().click();
  await expect(page.getByTestId('payment-page')).toBeVisible();
  await fits();
  await tall(page.getByTestId('payment-means'));
  await accessible();
  await openDialog(page, 'means-CLEAR', 'clear-means');
  await expectText(page.getByTestId('effect-covered'), '280,000 ← 0,000');
  await page.getByTestId('clear-means-save').click();
  await expect(page.getByTestId('means-status')).toHaveText('مستخلص');
  await expect(page.getByTestId('payment-title')).toBeFocused();

  await page.goto('/ar/payments?tab=payments');
  await expect(page.getByTestId('payment-row')).toBeVisible();
  await fits();
  await accessible();
  await page.goto('/ar/payments?tab=desk');
  await expect(page.getByTestId('desk-net')).toBeVisible();
  await fits();
  await accessible();

  // The school loses its Arabic name: the Arabic receipt is refused, with the setting to open.
  await stub('/__stub/receipt-names', { establishmentId: E1, nameAr: null });
  await page.goto('/ar/payments?tab=payments');
  await page.getByTestId('payment-row').getByRole('link').first().click();
  await page.getByTestId('print-ar').click();
  await expect(page.getByTestId('receipt-no-arabic').getByRole('link')).toBeVisible();
  expect((await prints()).prints).toHaveLength(1);
});
