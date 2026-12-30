import { expect, test } from '@playwright/test';
import { choose, login, ORG_A, stub } from './helpers';
import {
  addCheque,
  daysAgo,
  E1,
  E2,
  expectText,
  FAMILY_FERCHICHI,
  newPayment,
  paymentPage,
  prints,
  RAYEN,
  seed,
  seedSchool,
  switchUser,
  typeCash,
} from './payments-helpers';
import {
  ACCOUNTANT_E1,
  DIRECTOR_E1,
  FAMILY_BEN_SALAH,
  openDialog,
  OWNER,
  SECRETARY_E1,
  YASSINE,
} from './students-helpers';

// F-105 screens 1 to 7. On a phone and in Arabic: payments-phone.spec.ts.
test.beforeEach(seedSchool);

test('usual case: find the family, type, Enter, print; one click asks for one PDF (AC-1…AC-7, AC-41, AC-49)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page, SECRETARY_E1, '/fr');
  await page.getByTestId('nav-payments').click();
  await expect(page.getByTestId('grid-card')).toBeVisible();
  await page.getByTestId('payment-new').click();
  await expect(page.getByTestId('family-search')).toBeFocused();
  await page.getByTestId('family-search').fill('mariem');
  const result = page.getByTestId('family-result');
  await expectText(result, /^Famille Ben Salah.*Yassine 00001 · Mariem 00002 · Tuteurs/);
  await expectText(result, /6 430,000$/);
  // A name never goes in the URL.
  expect(page.url()).not.toContain('mariem');
  await result.click();
  await expect(page.locator('[data-first]')).toBeFocused();
  await page.locator('[data-first]').pressSequentially('622');
  await expect(page.getByTestId('sharing-row').first()).toBeVisible();
  await expectText(page.getByTestId('payment-save'), 'Enregistrer : 622,000 DT');
  await expectText(page.getByTestId('sum-left'), '6 430,000 → 5 808,000');

  // Everything is on one screen of 1440 × 900.
  await expect(page.getByTestId('payment-save')).toBeInViewport({ ratio: 1 });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollHeight - document.documentElement.clientHeight,
  );
  expect(overflow).toBeLessThanOrEqual(0);

  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/fr\/payments\/[^/]+\/[^/]+\/saved$/);
  await expectText(page.getByTestId('saved-title'), 'Paiement enregistré : 622,000 DT');
  await expectText(page.getByTestId('saved-receipt'), 'Famille Ben SalahReçu n° 2026-2027 / 00001');
  await expectText(page.getByTestId('saved-left'), '5 808,000');
  await expect(page.getByTestId('print-fr')).toBeFocused();
  expect((await prints()).prints).toEqual([]);

  await page.keyboard.press('Enter');
  await expect(page.getByTestId('receipt-paper').getByRole('img')).toBeVisible();
  await expect(page.getByTestId('receipt-copy')).toHaveText(
    'Première ouverture : c’est l’original.',
  );
  // The picture is a real A4 page drawn by pdf.js, with its worker from our own origin.
  const size = await page
    .getByTestId('receipt-paper')
    .getByRole('img')
    .evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight]);
  expect(size[0]).toBeGreaterThan(1500);
  expect(size[1] / size[0]).toBeCloseTo(1.415, 2);
  expect((await prints()).prints).toHaveLength(1);

  // On paper: the receipt only.
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByTestId('app-sidebar')).toBeHidden();
  await expect(page.locator('[data-receipt-print] img')).toBeVisible();
  await page.emulateMedia({ media: 'screen' });

  // Back and forward show the same paper: nothing new is asked.
  await page.goBack();
  await expect(page.getByTestId('payment-saved')).toBeVisible();
  await page.goForward();
  await expect(page.getByTestId('receipt-paper')).toBeVisible();
  expect((await prints()).prints).toHaveLength(1);
  // A reload is not a click.
  await page.reload();
  await expect(page.getByTestId('receipt-closed')).toBeVisible();
  expect((await prints()).prints).toHaveLength(1);
  await page.getByTestId('receipt-ar').click();
  await expect(page.getByTestId('receipt-copy')).toContainText('Duplicata');
  expect((await prints()).prints).toEqual([
    expect.objectContaining({ language: 'fr', copy: 'ORIGINAL' }),
    expect.objectContaining({ language: 'ar', copy: 'DUPLICATE' }),
  ]);
});

test('a slow page: no amount is typed before the form listens, so none is lost (AC-3)', async ({
  page,
}) => {
  await page.route('**/_next/static/**/*.js', async (route) => {
    await new Promise((done) => setTimeout(done, 1_500));
    await route.continue();
  });
  await login(page, SECRETARY_E1, newPayment(FAMILY_FERCHICHI));
  const amount = page.locator('[data-first]');
  await expect(amount).toBeVisible();
  await expect(amount).toBeDisabled();
  // Waits until the field opens, then the cursor is in it.
  await expect(amount).toBeFocused({ timeout: 20_000 });
  await page.keyboard.type('75');
  await expectText(page.getByTestId('payment-save'), 'Enregistrer : 75,000 DT');
});

test('the example of the spec: cash and two cheques; the cheque is rejected, then put back (AC-3…AC-11, AC-18…AC-22)', async ({
  page,
}) => {
  await login(page, DIRECTOR_E1, newPayment(FAMILY_BEN_SALAH));
  await typeCash(page, '900');
  const a = await addCheque(page, { amount: '622', number: '1204581', date: '2026-10-05' });
  const b = await addCheque(page, { amount: '700', number: '1204582', date: '2026-11-05' });
  await page.getByTestId('payment-date').fill('2026-09-20');
  await expectText(
    a.getByTestId('means-cover'),
    'Couvre : octobre (Yassine 212,000, Mariem 342,000), novembre (Yassine 68,000)',
  );
  await expectText(
    b.getByTestId('means-cover'),
    'Couvre : novembre (Yassine 212,000, Mariem 342,000), décembre (Yassine 146,000)',
  );
  await expectText(page.getByTestId('sum-total'), '2 222,000 DT');
  await expectText(page.getByTestId('sum-left'), '6 430,000 → 4 208,000');
  await page.getByTestId('payment-save').click();
  await expectText(page.getByTestId('saved-paid'), '900,000');
  await expectText(page.getByTestId('saved-covered'), '1 322,000');
  await expectText(page.getByTestId('saved-left'), '4 208,000');
  await page.getByTestId('saved-view').click();
  await expect(page).toHaveURL(/\/payments\/[^/]+\/[^/]+$/);
  const url = new URL(page.url()).pathname;

  // The accountant marks it rejected; nothing else is offered to them.
  await switchUser(page, ACCOUNTANT_E1, url);
  await expect(page.getByTestId('payment-cancel')).toHaveCount(0);
  await expect(page.getByTestId('means-RETURN')).toHaveCount(0);
  await openDialog(page, page.getByTestId('means-REJECT').first(), 'reject-means');
  const again = page.getByTestId('effect-lines');
  await expect(again).toContainText('Échéances de nouveau dues');
  await expect(again.getByTestId('installment-label').first()).toHaveText('En retard');
  await expectText(page.getByTestId('effect-covered'), '1 322,000 → 700,000');
  await expectText(page.getByTestId('effect-left'), '4 208,000 → 4 830,000');
  await page.getByTestId('means-date').fill('2026-10-08');
  await choose(page.getByTestId('reject-reason'), 'NOT_ENOUGH_MONEY');
  await page.getByTestId('reject-means-save').click();
  await expect(page.getByTestId('done-status')).toHaveText('Enregistré.');
  await expect(page.getByTestId('payment-title')).toBeFocused();
  await expect(page.getByTestId('payment-status')).toHaveText('Chèque ou traite rejeté');
  await expectText(
    page.getByTestId('means').nth(1),
    /Rejetéle 08\/10\/2026 · Pas assez d’argent sur le compte/,
  );
  await expect(page.getByTestId('means-PUT_BACK')).toHaveCount(0);

  // A wrong status: the director corrects it.
  await switchUser(page, DIRECTOR_E1, url);
  await openDialog(page, 'means-PUT_BACK', 'put-back-means');
  await expectText(page.getByTestId('effect-left'), '4 830,000 → 4 208,000');
  await page.getByTestId('put-back-means-save').click();
  await expect(page.getByTestId('means-status').first()).toHaveText('Reçu, à l’école');
  await expect(page.getByTestId('payment-history')).toContainText('remis en « reçu »');
});

test('credit, refund and cancellation; the owner sees them (AC-24…AC-27, AC-37…AC-40)', async ({
  page,
}) => {
  // 300 in cash, of which 100 for an installment.
  const id = await seed({
    familyId: FAMILY_FERCHICHI,
    username: SECRETARY_E1,
    means: [{ method: 'CASH', amount: '300.000' }],
    share: '100.000',
  });
  await login(page, DIRECTOR_E1, paymentPage(id));
  await expectText(page.getByTestId('means-credit'), 'Reste en avoir200,000');

  // The credit pays an installment, from "Nouveau paiement".
  await page.goto(newPayment(FAMILY_FERCHICHI));
  await openDialog(page, 'use-credit-open', 'use-credit');
  await page.getByTestId('credit-amount').fill('50');
  await expectText(page.getByTestId('effect-credit'), '200,000 → 150,000');
  await page.getByTestId('use-credit-save').click();
  await expectText(page.getByTestId('family-credit'), '150,000 DT');

  await page.goto(paymentPage(id));
  await openDialog(page, 'refund-open', 'refund-credit');
  await expect(page.getByTestId('refund-amount')).toHaveValue('150,000');
  await page.getByTestId('refund-reason').fill('Trop versé');
  await expectText(page.getByTestId('effect-credit'), '150,000 → 0,000');
  await page.getByTestId('refund-credit-save').click();
  await expectText(page.getByTestId('payment-refund'), /Remboursé.*Espèces · Trop versé150,000/);

  // The refund is cancelled first, from the dialog that refuses.
  await openDialog(page, 'payment-cancel', 'cancel-payment');
  await expectText(page.getByTestId('cancel-refunded'), /\(150,000 DT\)/);
  await page.getByTestId('cancel-refund-first').click();
  await page.getByTestId('cancel-refund-reason').fill('Erreur');
  await page.getByTestId('cancel-refund-save').click();
  await expect(page.getByTestId('payment-refund')).toContainText('Annulé');

  await openDialog(page, 'payment-cancel', 'cancel-payment');
  await page.getByTestId('cancel-reason').fill('Montant mal saisi');
  await expectText(page.getByTestId('effect-paid'), '150,000 → 0,000');
  await page.getByTestId('cancel-payment-save').click();
  await expect(page.getByTestId('payment-cancelled')).toContainText('Montant mal saisi');
  await expect(page.getByTestId('payment-cancel')).toHaveCount(0);

  await switchUser(page, OWNER, `/fr/payments?establishment=${E1}&tab=payments`);
  await expect(page.getByTestId('payment-row')).toContainText('Annulé');
  await page.getByTestId('tab-reversals').click();
  await expect(page.getByTestId('reversal')).toHaveCount(2);
  await expectText(page.getByTestId('reversal').first(), /Paiement annulé.*Famille Ferchichi/);
  await expect(page.getByTestId('reversal').last()).toContainText('Remboursement annulé ensuite');
  // Recorded by the secretary, cancelled by the director.
  await expect(page.getByTestId('same-person')).toHaveCount(0);
});

test('a refund whose answer is lost: said, and never recorded twice (AC-13, AC-27)', async ({
  page,
}) => {
  const id = await seed({
    familyId: FAMILY_FERCHICHI,
    username: SECRETARY_E1,
    means: [{ method: 'CASH', amount: '300.000' }],
    share: '100.000',
  });
  await login(page, DIRECTOR_E1, paymentPage(id));
  await openDialog(page, 'refund-open', 'refund-credit');
  await page.getByTestId('refund-amount').fill('50');
  await page.getByTestId('refund-reason').fill('Trop versé');
  await expectText(page.getByTestId('effect-credit'), '200,000 → 150,000');
  // The action is done, its answer never comes.
  let lost = false;
  await page.route('**/payments/**', async (route) => {
    if (lost || route.request().method() !== 'POST') return route.fallback();
    lost = true;
    await route.fetch();
    await route.abort('connectionreset');
  });
  await page.getByTestId('refund-credit-save').click();
  await expect(page.getByTestId('fee-plan-error')).toContainText('a peut-être été enregistrée');
  // The page behind already shows it.
  await expect(page.getByTestId('payment-refund')).toHaveCount(1);

  // Closed, reloaded, typed again with another amount: refused, because the first one is there.
  await page.getByTestId('refund-credit').getByRole('button', { name: 'Fermer' }).first().click();
  await page.getByTestId('leave-confirm').click();
  await page.reload();
  await openDialog(page, 'refund-open', 'refund-credit');
  await expect(page.getByTestId('refund-amount')).toHaveValue('150,000');
  await page.getByTestId('refund-amount').fill('60');
  await page.getByTestId('refund-reason').fill('Trop versé');
  await expectText(page.getByTestId('effect-credit'), '150,000 → 90,000');
  await page.getByTestId('refund-credit-save').click();
  await expect(page.getByTestId('fee-plan-error')).toContainText('Vérifiez d’abord');
  await expect(page.getByTestId('payment-refund')).toHaveCount(1);
});

test('a suspended organization reads the money; every button that writes says why (AC-57)', async ({
  page,
}) => {
  const id = await seed({
    familyId: FAMILY_FERCHICHI,
    username: SECRETARY_E1,
    means: [
      { method: 'CASH', amount: '300.000' },
      { method: 'CHEQUE', amount: '100.000', bank: 'STB', number: '77', date: '2027-01-05' },
    ],
    share: '100.000',
  });
  await stub('/__stub/organizations/status', { organizationId: ORG_A, status: 'SUSPENDED' });
  await login(page, DIRECTOR_E1, `/fr/families/${FAMILY_FERCHICHI}`);
  await expect(page.getByTestId('credit-use')).toBeDisabled();
  await expect(page.getByTestId('credit-refund')).toBeDisabled();
  await expect(page.getByTestId('suspended-reason')).toContainText(
    'Votre organisation est suspendue',
  );
  await expect(page.getByTestId('family-new-payment')).toHaveCount(0);
  await page.goto(paymentPage(id));
  await expect(page.getByTestId('suspended-reason')).toBeVisible();
  await expect(page.getByTestId('print-fr')).toBeDisabled();
  for (const button of ['payment-cancel', 'refund-open', 'means-CLEAR']) {
    await expect(page.getByTestId(button)).toHaveCount(0);
  }
  await page.goto(`${paymentPage(id)}/receipt`);
  await expect(page.getByTestId('receipt-open')).toBeDisabled();
  await page.goto(newPayment(FAMILY_FERCHICHI));
  await expect(page.getByTestId('payment-closed')).toBeVisible();
  expect((await prints()).prints).toEqual([]);
});

test('the days of the filters are typed on a keyboard (AC-60)', async ({ page }) => {
  await seed({
    familyId: FAMILY_FERCHICHI,
    username: SECRETARY_E1,
    means: [{ method: 'CASH', amount: '20.000' }],
  });
  await login(page, OWNER, `/fr/payments?establishment=${E1}&tab=payments`);
  const typeDay = async (id: string, digits: string) => {
    await expect(page.getByTestId(id)).toBeEnabled();
    await page.getByTestId(id).focus();
    await page.keyboard.type(digits, { delay: 60 });
  };
  await typeDay('payments-from', '15092026');
  await expect(page).toHaveURL(/from=2026-09-15/);
  await expect(page.getByTestId('payments-from')).toBeFocused();
  await expect(page.getByTestId('payment-row')).toHaveCount(1);
  await page.goto(`/fr/payments?establishment=${E1}&tab=desk`);
  await typeDay('desk-day', '05102026');
  await expect(page).toHaveURL(/day=2026-10-05/);
  await expect(page.getByTestId('desk-empty')).toBeVisible();
  await expect(page.getByTestId('desk-day')).toBeFocused();
});

test('possible duplicate, then changed by someone else: nothing twice (AC-13…AC-15)', async ({
  page,
}) => {
  await login(page, SECRETARY_E1, newPayment(FAMILY_FERCHICHI));
  await typeCash(page, '100');
  await expect(page.getByTestId('sharing-row').first()).toBeVisible();
  // Another person saves the same amount meanwhile.
  await seed({
    familyId: FAMILY_FERCHICHI,
    username: ACCOUNTANT_E1,
    means: [{ method: 'CASH', amount: '100.000' }],
  });
  await page.getByTestId('payment-save').click();
  await expect(page.getByTestId('payment-conflict')).toBeVisible();
  await expect(page.locator('[data-first]')).toHaveValue('100');
  await expectText(page.getByTestId('family-left'), '2 850,000 DT');
  await expect(page.getByTestId('sharing-proposal')).toHaveAttribute('aria-busy', 'false');
  await page.getByTestId('payment-save').click();
  await expect(page.getByTestId('possible-duplicate')).toContainText('Hatem Ayadi');
  await expect(page.getByTestId('duplicate-back')).toBeFocused();
  await page.getByTestId('duplicate-confirm').click();
  await expect(page.getByTestId('payment-saved')).toBeVisible();
  const { keys } = await prints();
  expect(keys).toHaveLength(3);
  expect(new Set(keys).size).toBe(1);
});

test('leaving with an amount typed asks, by a link, the language and Back (choice 13)', async ({
  page,
}) => {
  await login(page, SECRETARY_E1, `/fr/payments/new?establishment=${E1}`);
  await page.getByTestId('family-search').fill('00011');
  await page.getByTestId('family-result').click();
  await typeCash(page, '75');
  const dialog = page.getByTestId('leave-page');
  await page.getByTestId('nav-students').click();
  await expect(dialog).toContainText('Ce que vous avez écrit sera perdu.');
  await page.getByTestId('leave-page-stay').click();
  await page.getByTestId('language-switcher').click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await page.goBack();
  await expect(dialog).toBeVisible();
  await page.getByTestId('leave-page-stay').click();
  await expect(page.locator('[data-first]')).toHaveValue('75');
  // Emptied and typed again: "Quitter" still leaves.
  await page.locator('[data-first]').fill('');
  await page.locator('[data-first]').fill('80');
  await page.goBack();
  await page.getByTestId('leave-page-confirm').click();
  await expect(page.getByTestId('family-search')).toBeVisible();
});

test('Caisse du jour: a secretary sees their own payments, the accountant everything (AC-53…AC-56)', async ({
  page,
}) => {
  const own = await seed({
    familyId: FAMILY_FERCHICHI,
    username: SECRETARY_E1,
    means: [{ method: 'CASH', amount: '120.000' }],
    paymentDate: daysAgo(1).slice(0, 10),
  });
  await seed({
    familyId: FAMILY_BEN_SALAH,
    username: ACCOUNTANT_E1,
    means: [{ method: 'TRANSFER', amount: '410.000', number: 'VIR-12', date: '2026-12-01' }],
  });
  await login(page, SECRETARY_E1, '/fr/payments');
  await page.getByTestId('tab-desk').click();
  await expect(page.getByTestId('desk-own')).toBeVisible();
  await expectText(page.getByTestId('desk-net'), '120,000 DT');
  await expect(page.getByTestId('desk-refunded')).toHaveCount(0);
  await expect(page.getByTestId('desk-payments')).toContainText('(1)');
  await expect(page.getByTestId('desk-other-date')).toBeVisible();
  await page.getByRole('link', { name: 'Veille' }).click();
  await expect(page.getByTestId('desk-empty')).toBeVisible();

  await switchUser(page, DIRECTOR_E1, paymentPage(own));
  await openDialog(page, 'payment-cancel', 'cancel-payment');
  await page.getByTestId('cancel-reason').fill('Erreur');
  await page.getByTestId('cancel-payment-save').click();
  await expect(page.getByTestId('payment-cancelled')).toBeVisible();
  await page.goto('/fr/payments?tab=desk');
  await expect(page.getByTestId('desk-own')).toHaveCount(0);
  await expectText(page.getByTestId('desk-net'), '0,000 DT');
  await expectText(page.getByTestId('desk-totals'), 'Total120,0000,0000,000410,000530,000');
  await expect(page.getByTestId('desk-movements')).toContainText('Paiement annulé');
});

test('a former student: names and amounts, never the family page (AC-2)', async ({ page }) => {
  await stub('/__stub/former-student', { studentId: RAYEN, establishmentId: E2 });
  await login(page, SECRETARY_E1, `/fr/payments/new?establishment=${E1}`);
  await page.getByTestId('family-search').fill('rayen');
  await expectText(page.getByTestId('family-result'), /^Rayen FerchichiAncien élève/);
  await page.getByTestId('family-result').click();
  await expect(page.getByTestId('former-student')).toBeVisible();
  await typeCash(page, '10');
  await page.getByTestId('payment-save').click();
  await expect(page.getByTestId('payment-saved')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Page de la famille' })).toHaveCount(0);
  await expect(page.getByTestId('payment-saved')).not.toContainText('Famille');
});

test('search, filters and pages; the entry points of the student and the family (AC-40)', async ({
  page,
}) => {
  for (let i = 1; i <= 27; i++) {
    await seed({
      familyId: i === 27 ? FAMILY_FERCHICHI : FAMILY_BEN_SALAH,
      username: i % 2 ? SECRETARY_E1 : ACCOUNTANT_E1,
      means: [{ method: 'CASH', amount: `${i}.000` }],
      at: daysAgo(30 - i),
    });
  }
  await login(page, OWNER, `/fr/payments?establishment=${E1}&tab=payments`);
  await expect(page.getByTestId('payment-row')).toHaveCount(25);
  await page.getByTestId('pager-next').click();
  await expect(page.getByTestId('payment-row')).toHaveCount(2);
  await page.getByTestId('payments-search').fill('00027');
  await expect(page.getByTestId('payment-row')).toHaveCount(1);
  await expectText(page.getByTestId('payment-row'), /Famille Ferchichi.*27,000$/);
  expect(page.url()).not.toContain('00027');
  await page.getByTestId('payments-search').fill('personne');
  await page.getByTestId('payments-clear').click();
  await expect(page.getByTestId('payment-row')).toHaveCount(25);
  const person = page.getByTestId('payments-person');
  await choose(person, { label: /Hatem Ayadi/ });
  await expect(page).toHaveURL(/person=/);
  await expect(page.getByTestId('payment-row')).toHaveCount(13);

  await page.goto(`/fr/students/${YASSINE}?tab=fees`);
  await page.getByTestId('student-new-payment').click();
  await expect(page.getByTestId('new-payment')).toBeVisible();
  await page.goto(`/fr/families/${FAMILY_BEN_SALAH}`);
  // Each school receives its own money.
  await openDialog(page, 'family-new-payment', 'pick-establishment');
  await expect(page.getByTestId('pick-establishment-option')).toHaveCount(2);
  await page.getByTestId('pick-establishment-option').first().click();
  await expectText(page.getByTestId('payment-family'), /^Famille Ben Salah/);
});
