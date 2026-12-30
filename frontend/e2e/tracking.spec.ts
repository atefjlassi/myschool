import AxeBuilder from '@axe-core/playwright';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { animationsDone, choose, login, ORG_A, settled, stub } from './helpers';
import {
  daysAgo,
  E1,
  expectText,
  FAMILY_FERCHICHI,
  paymentPage,
  prints,
  seed,
  seedSchool,
  switchUser,
  text,
} from './payments-helpers';
import {
  ACCOUNTANT_E1,
  DIRECTOR_E1,
  FAMILY_BEN_SALAH,
  OWNER,
  SECRETARY_E1,
} from './students-helpers';

// F-106: payment table, "Impayés", "Chèques et traites", home card. No trace: see payments-phone.spec.ts.
test.use({ trace: 'off' });
test.beforeEach(seedSchool);

const GRID = `/fr/payments?establishment=${E1}`;
const LATE = `${GRID}&tab=late`;
const CHEQUES = `${GRID}&tab=cheques`;
const day = (n: number) => daysAgo(n).slice(0, 10);
const cheque = (amount: string, number: string, date: string) => ({
  method: 'CHEQUE',
  amount,
  bank: 'BIAT',
  number,
  date,
});
/** The help of the first visit is not what these tests are about. */
const readHelp = (page: Page) =>
  page.addInitScript(() => localStorage.setItem('myschool.payment-grid.help', '1'));
const wide = async (page: Page) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await readHelp(page);
};
const boxes = (page: Page, label: string) =>
  page.locator(`[data-testid^="box-"][data-label="${label}"]:visible`);
const place = async (box: Locator) => ({
  month: (await box.getAttribute('data-testid'))!,
  student: await box.evaluate((el) =>
    el
      .closest('[data-testid="grid-row"]')!
      .querySelector('[data-testid="grid-student"]')!
      .getAttribute('href')!,
  ),
});
/** The same box, whatever its state becomes. */
const boxAt = (page: Page, at: { month: string; student: string }) =>
  page
    .locator('[data-testid="grid-row"]:visible')
    .filter({ has: page.locator(`[href="${at.student}"]`) })
    .getByTestId(at.month);
const accessible = async (page: Page, scope = '#main') => {
  await animationsDone(page);
  const { violations } = await new AxeBuilder({ page }).include(scope).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
};
const fits = async (page: Page) =>
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);

test('one click pays a month, a double click pays it once, "Annuler" takes it back (AC-45…AC-47, AC-52, AC-55)', async ({
  page,
}) => {
  await wide(page);
  await login(page, SECRETARY_E1, '/fr');
  await page.getByTestId('nav-payments').click();
  const late = boxes(page, 'LATE').first();
  await expect(late.getByTestId('box-circle')).toBeEnabled();
  const at = await place(late);
  const box = boxAt(page, at);
  await box.getByTestId('box-circle').dblclick();
  await expectText(page.getByTestId('grid-saved'), /payé\. [\d ,]+ DT en espèces, reçu 2026-2027/);
  await expect(box).toHaveAttribute('data-label', 'PAID');
  await expect(page.getByTestId('month-window')).toHaveCount(0);
  expect((await prints()).keys).toHaveLength(1);

  await page.getByTestId('grid-undo').click();
  await expectText(page.getByTestId('grid-saved'), /^Paiement annulé/);
  await expect(box).toHaveAttribute('data-label', 'LATE');

  // The answer of a click stays after the page is asked again, and after a reload.
  await box.getByTestId('box-circle').click();
  await expect(box).toHaveAttribute('data-label', 'PAID');
  await page.reload();
  await expect(box).toHaveAttribute('data-label', 'PAID');

  // Paid: the circle opens the details, and nothing is cancelled (AC-51, AC-52).
  await expect(box.getByTestId('box-circle')).toBeEnabled();
  await box.getByTestId('box-circle').click();
  await expect(page.getByTestId('window-paid')).toContainText('Espèces');
  await page.getByTestId('window-unpaid').click();
  await expect(box).toHaveAttribute('data-label', 'LATE');
});

test('a click of 20 minutes ago: the secretary asks the director, who cancels it (AC-52)', async ({
  page,
}) => {
  await wide(page);
  await login(page, SECRETARY_E1, GRID);
  const late = boxes(page, 'LATE').first();
  await expect(late.getByTestId('box-circle')).toBeEnabled();
  const box = boxAt(page, await place(late));
  await box.getByTestId('box-circle').click();
  await expect(page.getByTestId('grid-saved')).toBeVisible();
  // The payment of the click, from its receipt.
  await page.getByTestId('grid-print').click();
  await expect(page).toHaveURL(/\/payments\/[^/]+\/[^/]+\/receipt/);
  const id = new URL(page.url()).pathname.split('/').at(-2)!;
  await stub('/__stub/payment-age', { id, minutes: 20 });
  await page.goto(GRID);
  await expect(box.getByTestId('box-amount')).toBeEnabled();
  await box.getByTestId('box-amount').click();
  await expect(page.getByTestId('window-ask-director')).toBeVisible();
  await expect(page.getByTestId('window-unpaid')).toHaveCount(0);

  await switchUser(page, DIRECTOR_E1, GRID);
  await expect(box.getByTestId('box-amount')).toBeEnabled();
  await box.getByTestId('box-amount').click();
  await page.getByTestId('window-unpaid').click();
  await expect(box).toHaveAttribute('data-label', 'LATE');
});

test('the window: one cheque for two months, then its status (AC-49…AC-51, AC-53)', async ({
  page,
}) => {
  await wide(page);
  await login(page, DIRECTOR_E1, GRID);
  const late = boxes(page, 'LATE').first();
  await expect(late.getByTestId('box-amount')).toBeEnabled();
  const box = boxAt(page, await place(late));
  await box.getByTestId('box-amount').click();
  const window = page.getByTestId('month-window');
  await window.getByTestId('window-others').getByRole('button').first().click();
  await expect(window.getByRole('button', { pressed: true })).toHaveCount(2);
  await window.getByTestId('window-CHEQUE').click();
  await window.getByLabel('Banque').fill('BIAT');
  await window.getByLabel('Numéro').fill('5550001');
  await window.getByLabel('Date écrite dessus').fill(day(1));
  await window.getByTestId('window-save').click();
  await expectText(page.getByTestId('grid-saved'), /enregistrés \(Chèque\), reçu/);
  await expect(box).toHaveAttribute('data-label', 'COVERED_BY_CHEQUE');
  await expect(boxes(page, 'COVERED_BY_CHEQUE')).not.toHaveCount(0);

  await expect(box.getByTestId('box-circle')).toBeEnabled();
  await box.getByTestId('box-circle').click();
  await expect(window).toContainText('5550001');
  await expect(window.getByTestId('window-covers')).toContainText('aussi d’autres mois');
  await window.getByTestId('paper-DEPOSITED').click();
  await window.getByTestId('paper-save').click();
  await expectText(page.getByTestId('grid-saved'), /5550001.*Remis à la banque/);
  // Still covered: a deposit changes no amount (AC-21).
  await expect(box).toHaveAttribute('data-label', 'COVERED_BY_CHEQUE');

  await box.getByTestId('box-circle').click();
  // At the bank: not returned to the family (AC-27).
  await expect(window.getByTestId('paper-RETURNED')).toHaveAttribute('data-disabled', '');
  await window.getByTestId('paper-CLEARED').click();
  await window.getByTestId('paper-save').click();
  await expect(box).toHaveAttribute('data-label', 'PAID');
});

test('filters inside the table, the keyboard, and no total for a director (AC-31, AC-59, AC-60)', async ({
  page,
}) => {
  await wide(page);
  await login(page, DIRECTOR_E1, GRID);
  await expect(page.getByTestId('grid-late-only')).toBeEnabled();
  await expect(page.getByTestId('money-totals')).toHaveCount(0);
  await expect(page.getByTestId('grid-class').first()).toBeVisible();
  const rows = page.locator('[data-testid="grid-row"]:visible');
  await page.getByLabel('Élève', { exact: true }).fill('zzz');
  await expect(page.getByTestId('grid-no-result')).toBeVisible();
  expect(page.url()).not.toContain('zzz');
  await page.getByTestId('grid-clear').click();
  await expect(rows.first()).toBeVisible();

  // One Tab enters the table; the arrows move from box to box; Enter opens the window.
  await rows.first().getByTestId('grid-student').focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-testid="box-amount"]:focus')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('month-window')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('month-window')).toHaveCount(0);
  await expect(page.locator('[data-testid="box-amount"]:focus')).toHaveCount(1);

  await switchUser(page, OWNER, GRID);
  await expectText(page.getByTestId('money-totals'), /^En retard[\d ,]+ DT/);
});

test('"Impayés": lines, details, filters, search and a new payment (AC-1…AC-16, AC-29)', async ({
  page,
}) => {
  await wide(page);
  await login(page, OWNER, LATE);
  const table = page.getByTestId('late-table');
  const family = table.getByTestId('late-family').filter({ hasText: 'Ben Salah' });
  await expect(family.getByTestId('late-details')).toBeEnabled();
  await expect(family.getByTestId('late-phone')).toHaveAttribute('href', /^tel:\+216/);
  await family.getByTestId('late-details').click();
  await expect(table.getByTestId('late-lines')).toContainText('Yassine');
  await expect(page.getByTestId('total-late')).toContainText('DT');

  await page.getByTestId('late-search').fill('ferchichi');
  await expect(table.getByTestId('late-family')).toHaveCount(1);
  await expect(page.getByTestId('total-found')).toBeVisible();
  expect(page.url()).not.toContain('ferchichi');
  await page.reload();
  // The text is still there after a reload (AC-13).
  await expect(page.getByTestId('late-search')).toHaveValue('ferchichi');
  await expect(table.getByTestId('late-family')).toHaveCount(1);
  await page.getByTestId('late-search').fill('');
  await choose(page.getByTestId('late-situation'), 'rejected');
  await expect(page).toHaveURL(/situation=rejected/);
  await expect(page.getByTestId('late-no-result')).toBeVisible();
  await page.getByTestId('late-clear').click();
  await expect(family).toBeVisible();
  await family.getByTestId('late-pay').click();
  await expect(page).toHaveURL(new RegExp(`payments/new.*${FAMILY_BEN_SALAH}`));
});

test('"Chèques et traites": to the bank, cleared, rejected; a secretary only reads (AC-17…AC-28)', async ({
  page,
}) => {
  await seed({
    familyId: FAMILY_BEN_SALAH,
    username: SECRETARY_E1,
    means: [cheque('200.000', '1001', day(40)), cheque('300.500', '1002', day(2))],
    at: daysAgo(45),
  });
  const other = await seed({
    familyId: FAMILY_FERCHICHI,
    username: SECRETARY_E1,
    means: [cheque('100.000', '1003', day(1))],
    at: daysAgo(3),
  });
  await wide(page);
  await login(page, ACCOUNTANT_E1, CHEQUES);
  const table = page.getByTestId('cheques-table');
  await expect(table.getByTestId('cheque')).toHaveCount(3);
  await expectText(table.getByTestId('cheque').first(), /il y a 40 jours/);
  await expect(page.getByTestId('cheques-total')).toHaveCount(0);
  await expect(table.getByTestId('cheques-tick-all')).toBeEnabled();
  await table.getByTestId('cheques-tick-all').click();
  await expectText(page.getByTestId('cheques-sum'), '600,500 DT');
  await page.getByTestId('cheques-deposit').click();
  await expectText(page.getByTestId('batch-sum'), '600,500');
  await page.getByRole('button', { name: 'Confirmer' }).click();
  await expect(page.getByTestId('cheques-empty')).toBeVisible();
  await page.getByTestId('cheques-DEPOSITED').click();
  await expect(table.getByTestId('cheque')).toHaveCount(3);

  // The payment page has the date and who marked it (AC-28).
  await page.goto(paymentPage(other));
  await expect(page.getByTestId('means-status')).toHaveText('Remis à la banque');
  await expect(page.getByTestId('payment-history')).toContainText(/remis à la banque/i);

  await page.goto(`${CHEQUES}&group=DEPOSITED`);
  const row = (n: string) => table.getByTestId('cheque').filter({ hasText: n });
  await expect(row('1001').getByTestId('cheque-tick')).toBeEnabled();
  await row('1001').getByTestId('cheque-tick').click();
  await page.getByTestId('cheques-clear-many').click();
  await page.getByRole('button', { name: 'Confirmer' }).click();
  await expect(table.getByTestId('cheque')).toHaveCount(2);
  await row('1002').getByTestId('cheque-tick').click();
  await page.getByTestId('cheques-undo').click();
  await page.getByRole('button', { name: 'Confirmer' }).click();
  await expect(table.getByTestId('cheque')).toHaveCount(1);

  await row('1003').getByTestId('cheque-reject').click();
  await choose(page.getByTestId('reject-reason'), { index: 1 });
  await page.getByTestId('reject-means-save').click();
  await expect(page.getByTestId('cheques-empty')).toBeVisible();
  await page.getByTestId('cheques-REJECTED').click();
  await expect(row('1003').getByTestId('cheque-family-late')).toBeVisible();

  await switchUser(page, SECRETARY_E1, CHEQUES);
  await expect(row('1002')).toBeVisible();
  await expect(table.getByRole('checkbox')).toHaveCount(0);
  await expect(table.getByTestId('cheque-reject')).toHaveCount(0);
});

test('home: amounts for the owner, two numbers for the secretary, each opens its list (AC-32…AC-34)', async ({
  page,
}) => {
  await login(page, SECRETARY_E1, '/fr');
  const card = page.getByTestId('home-money').first();
  await expect(card.getByTestId('home-late')).toBeVisible();
  expect(await text(card)).not.toMatch(/DT|\d,\d{3}/);
  await card.getByTestId('home-late').click();
  await expect(page.getByTestId('late-card')).toBeVisible();

  await switchUser(page, OWNER, '/fr');
  await expect(card.getByTestId('home-year')).toBeVisible();
  await expect(card.getByTestId('home-late')).toContainText('DT');
  await card.getByTestId('home-deposit').click();
  await expect(page).toHaveURL(/tab=cheques/);
});

test('suspended, prices not active, students without a price (AC-35, AC-36, AC-43)', async ({
  page,
}) => {
  await wide(page);
  await stub('/__stub/unpriced', { students: 2 });
  await stub('/__stub/organizations/status', { organizationId: ORG_A, status: 'SUSPENDED' });
  await login(page, DIRECTOR_E1, GRID);
  await expect(page.getByTestId('unpriced-students')).toContainText('2 élèves');
  await expect(page.getByLabel('Date des paiements')).toHaveCount(0);
  const late = boxes(page, 'LATE').first();
  await expect(late.getByTestId('box-circle')).toBeEnabled();
  await late.getByTestId('box-circle').click();
  await expect(page.getByTestId('window-fees')).toBeVisible();
  await expect(page.getByTestId('window-save')).toHaveCount(0);

  await stub('/__stub/reset', {});
  await switchUser(page, DIRECTOR_E1, LATE);
  await expect(page.getByTestId('plan-not-active')).toBeVisible();
  await expect(page.getByTestId('nobody-late')).toHaveCount(0);
  await page.goto(CHEQUES);
  await expect(page.getByTestId('cheques-never')).toBeVisible();
});

test('axe on a computer: table, window, lists and home, light and dark (AC-41, AC-42)', async ({
  page,
  context,
  baseURL,
}) => {
  test.slow();
  await seed({
    familyId: FAMILY_BEN_SALAH,
    username: SECRETARY_E1,
    means: [
      { method: 'CASH', amount: '900.000' },
      cheque('622.000', '1204581', day(5)),
      cheque('100.000', '1204582', day(1)),
    ],
    at: daysAgo(30),
  });
  await wide(page);
  await login(page, OWNER, GRID);
  for (const theme of ['light', 'dark']) {
    await context.addCookies([{ name: 'myschool_theme', value: theme, url: baseURL }]);
    await page.goto(GRID);
    await expect(boxes(page, 'LATE').first().getByTestId('box-amount')).toBeEnabled();
    await accessible(page);
    await boxes(page, 'LATE').first().getByTestId('box-amount').click();
    await expect(page.getByTestId('window-fees')).toBeVisible();
    await accessible(page, '[data-testid="month-window"]');
    await page.goto(LATE);
    await page.getByTestId('late-table').getByTestId('late-details').first().click();
    await expect(page.getByTestId('late-table').getByTestId('late-lines')).toBeVisible();
    await accessible(page);
    await page.goto(CHEQUES);
    await expect(page.getByTestId('cheques-tick-all')).toBeEnabled();
    await page.getByTestId('cheques-tick-all').click();
    await expect(page.getByTestId('cheques-bar')).toBeVisible();
    await accessible(page);
    await page.goto('/fr');
    await expect(page.getByTestId('home-money').first()).toBeVisible();
    await settled(page);
    await accessible(page, '[data-testid="home-money"]');
  }
});

test('Arabic, on a phone and a tablet: one click, the window, 44 px targets, no sideways scroll, axe (AC-41, AC-60)', async ({
  page,
}) => {
  test.slow();
  await seed({
    familyId: FAMILY_FERCHICHI,
    username: SECRETARY_E1,
    means: [cheque('100.000', '77', day(3))],
    at: daysAgo(20),
  });
  const tall = async (scope: Locator) => {
    // A window grows while it opens: measured too early, its buttons are smaller.
    await animationsDone(page);
    for (const button of await scope.locator('button:visible, a[data-testid]:visible').all()) {
      if (
        ['grid-student', 'late-family-link', 'toast-close'].includes(
          (await button.getAttribute('data-testid')) ?? '',
        )
      ) {
        continue; // Links in a text.
      }
      const box = await button.boundingBox();
      expect(box!.height, (await button.getAttribute('data-testid')) ?? '').toBeGreaterThanOrEqual(
        43.5,
      );
    }
  };
  await readHelp(page);
  await page.setViewportSize({ width: 375, height: 740 });
  const at = (tab: string) => `/ar/payments?establishment=${E1}${tab}`;
  await login(page, DIRECTOR_E1, at(''));
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  const open = page.locator('[data-testid^="box-"]:visible:not([data-label="PAID"])').first();
  await expect(open.getByTestId('box-circle')).toBeEnabled();
  await fits(page);
  await tall(page.getByTestId('grid-card'));
  await accessible(page);
  const box = boxAt(page, await place(open));
  await box.getByTestId('box-circle').click();
  await expect(box).toHaveAttribute('data-label', 'PAID');
  await page.getByTestId('toast-close').click();
  await box.getByTestId('box-amount').click();
  await expect(page.getByTestId('window-paid')).toContainText('نقد');
  await tall(page.getByTestId('month-window'));
  await fits(page);
  await accessible(page, '[data-testid="month-window"]');

  await page.goto(at('&tab=late'));
  await expect(page.getByTestId('late-cards').getByTestId('late-call').first()).toBeVisible();
  await fits(page);
  await tall(page.getByTestId('late-cards'));
  await accessible(page);
  await page.goto(at('&tab=cheques'));
  const cards = page.getByTestId('cheques-cards');
  await expect(cards.getByTestId('cheque-tick')).toBeEnabled();
  await cards.getByTestId('cheque-tick').click();
  await expect(page.getByTestId('cheques-bar')).toBeVisible();
  await fits(page);
  await accessible(page);
  await page.goto('/ar');
  await expect(page.getByTestId('home-money').first()).toBeVisible();
  await fits(page);

  // Three months on a tablet.
  await page.setViewportSize({ width: 820, height: 1100 });
  await page.goto(at(''));
  await expect(
    page.locator('[data-testid="grid-row"]:visible').first().locator('[data-testid^="box-2"]'),
  ).toHaveCount(3);
  await fits(page);
  await accessible(page);
});
