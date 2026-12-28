import AxeBuilder from '@axe-core/playwright';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { login, settled, stub } from './helpers';
import {
  ACCOUNTANT_E1,
  AHMED,
  DIRECTOR_E1,
  FAMILY_BEN_SALAH,
  openDialog,
  openMore,
  OWNER,
  SECRETARY_E1,
  YASSINE,
} from './students-helpers';

// F-104 part E on the stub (e2e/stub/student-fees.mjs). Plan of E1 2026-2027: tuition 280 a month
// (10 months), registration 150 once, canteen and transport 90; brothers 10 %, staff 20 %. Yassine
// is the first child of his family, Mariem the second, Amine is in E2.
const E1 = '0193b1c2-7a00-7000-8000-000000000501';
const YEAR = '0193b1c2-7a00-7000-8000-000000000601';
const MARIEM = '0193b1c2-7a00-7000-8000-000000000c02';
const fees = (id: string, locale = 'fr') => `/${locale}/students/${id}?tab=fees`;

const plan = (over: Record<string, unknown> = {}) =>
  stub('/__stub/fee-plan', { establishmentId: E1, academicYearId: YEAR, ...over });

test.beforeEach(async () => {
  await stub('/__stub/reset', {});
});

/** The amount without spaces, isolates and unit. */
const digits = async (target: Locator) =>
  ((await target.textContent()) ?? '').replace(/[^\d,→←−+]/g, '');
const expectDigits = (target: Locator, value: string) =>
  expect.poll(() => digits(target), { timeout: 10_000 }).toBe(value);

/** Another user: leave the page first, a refresh still running would start its own login. */
async function switchUser(page: Page, username: string, path: string) {
  await page.goto('about:blank');
  await page.context().clearCookies();
  await login(page, username, path);
}

async function subscribeTo(page: Page, from: string) {
  await openDialog(page, 'subscription-add', 'add-subscription');
  await page.getByTestId('sub-from').selectOption(from);
  await expect(page.getByTestId('effect-total')).toBeVisible();
  await page.getByTestId('add-subscription-save').click();
  await expect(page.getByTestId('add-subscription')).toHaveCount(0);
}

test('AC-16, AC-18, AC-21: the fees of a student, a subscription added then ended', async ({
  page,
}) => {
  await plan();
  await login(page, SECRETARY_E1, `/fr/students/${YASSINE}`);
  await page.getByTestId('tab-fees').click();
  // 150 + 10 × 280
  await expectDigits(page.getByTestId('fees-total'), '2950,000');
  await expectDigits(page.getByTestId('fees-balance-left'), '2950,000');
  // The oldest late month is open; any other opens with its box.
  await expect(page.getByTestId('fees-late')).toContainText('En retard aujourd’hui');
  await expect(page.locator('[data-month="2026-09"]').getByTestId('installment')).toHaveCount(2);
  await page.getByTestId('strip-2026-12').click();
  await expect(page.getByTestId('strip-2026-12')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-month="2026-12"]').getByTestId('installment')).toHaveCount(1);
  // A secretary receives the money: no correction, no discount.
  await expect(page.getByTestId('installment-correct')).toHaveCount(0);
  await expect(page.getByTestId('discount-give')).toHaveCount(0);
  await expect(page.getByTestId('fees-first-month')).toHaveCount(0);

  await openDialog(page, 'subscription-add', 'add-subscription');
  // Not in the past for a secretary; next month is proposed.
  await expect(page.getByTestId('sub-from').locator('option').first()).toHaveText('décembre 2026');
  await expect(page.getByTestId('sub-from')).toHaveValue('2027-01');
  await expectDigits(page.getByTestId('effect-difference'), '+540,000'); // 6 × 90
  await page.getByTestId('add-subscription-save').click();
  await expect(page.getByTestId('done-status')).toHaveText('Enregistré.');
  await expect(page.getByTestId('subscription')).toContainText('janvier 2027 → fin de l’année');
  await expectDigits(page.getByTestId('fees-total'), '3490,000');

  await openDialog(page, 'subscription-end', 'end-subscription');
  await page.getByTestId('sub-last').selectOption('2027-03');
  await expectDigits(page.getByTestId('effect-removed'), '−270,000');
  await page.getByTestId('end-subscription-save').click();
  await expect(page.getByTestId('subscription')).toContainText('janvier 2027 → mars 2027');
  await expectDigits(page.getByTestId('fees-total'), '3220,000');

  // Typed by mistake: everything goes.
  await openDialog(page, 'subscription-end', 'end-subscription');
  await page.getByTestId('subscription-mistake').click();
  await page.getByTestId('cancel-subscription-confirm').click();
  await expect(page.getByTestId('fees-subscriptions')).toContainText('Aucun abonnement.');
  await expectDigits(page.getByTestId('fees-total'), '2950,000');
});

test('AC-28, AC-29, AC-40: individual discount for two children, ended; a corrected amount', async ({
  page,
}) => {
  await plan();
  await login(page, DIRECTOR_E1, fees(MARIEM));
  await expectDigits(page.getByTestId('fees-total'), '2670,000'); // 150 + 10 × 252
  await expect(page.getByTestId('discount')).toContainText('10 % Remise fratrie, enfant n° 2');

  await openDialog(page, 'discount-give', 'individual-discount');
  await page.getByTestId('individual-discount-save').click();
  await expect(page.getByTestId('discount-value-wrong')).toHaveText(
    'Écrivez un nombre de 0 à 100.',
  );
  await expect(page.getByTestId('discount-value')).toBeFocused();
  await page.getByTestId('discount-value').fill('25');
  await expectDigits(page.getByTestId('effect-period'), '252,000→210,000');
  await page.getByTestId('individual-discount-save').click();
  await expect(page.getByTestId('discount-reason-error')).toHaveText('Écrivez le motif.');
  await page.getByTestId('discount-reason').fill('Accord avec la direction');
  await page.getByTestId('discount-sibling').check();
  await expectDigits(
    page.getByTestId('child-effect').getByTestId('effect-period'),
    '280,000→210,000',
  );
  await page.getByTestId('individual-discount-save').click();
  await expect(page.getByTestId('discount')).toHaveCount(2);
  await expect(page.getByTestId('fees-discounts')).toContainText('Accord avec la direction');
  await expectDigits(page.getByTestId('fees-total'), '2418,000'); // − 6 × 42

  await openDialog(page, page.getByTestId('discount-end').nth(1), 'end-discount');
  await page.getByTestId('end-discount-from').selectOption('2027-04');
  await expectDigits(page.getByTestId('effect-period'), '210,000→252,000');
  await page.getByTestId('end-discount-save').click();
  await expectDigits(page.getByTestId('fees-total'), '2544,000');

  const january = page.locator('[data-month="2027-01"]');
  await page.getByTestId('strip-2027-01').click();
  await openDialog(page, january.getByTestId('installment-correct'), 'correct-installment');
  await expect(page.getByTestId('correct-installment-save')).toBeDisabled();
  await page.getByTestId('correct-amount').fill('100,5');
  await expectDigits(page.getByTestId('effect-difference'), '−109,500');
  await page.getByTestId('correct-reason').fill('Absence longue');
  await page.getByTestId('correct-installment-save').click();
  await expect(january).toContainText('Montant corrigé');
  await expect(january).toContainText('Absence longue');
  await expectDigits(page.getByTestId('fees-total'), '2434,500');

  // The brother got it too; the Historique says what was done, never how much.
  await page.goto(fees(YASSINE));
  await expect(page.getByTestId('discount')).toContainText('25 % Remise individuelle');
  await page.goto(`/fr/students/${MARIEM}?tab=history`);
  await expect(page.getByTestId('history-table')).toContainText('A corrigé une échéance');
  await expect(page.getByTestId('history-table')).toContainText('A donné une remise');
  await expect(page.getByTestId('history-table')).toContainText('A arrêté une remise');
  await expect(page.getByTestId('history-table')).not.toContainText('Autre action');
});

test('AC-14: the first month; closing with a change asks first', async ({ page }) => {
  await plan();
  await login(page, DIRECTOR_E1, fees(YASSINE));
  await openDialog(page, 'first-month-edit', 'first-month');
  await page.getByTestId('first-month-from').selectOption('2026-11');
  await expectDigits(page.getByTestId('effect-difference'), '−560,000');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('leave-guard')).toBeVisible();
  await page.getByTestId('leave-guard').getByRole('button', { name: 'Continuer' }).click();
  await page.getByTestId('first-month-save').click();
  await expect(page.getByTestId('fees-first-month')).toContainText('novembre 2026');
  await expectDigits(page.getByTestId('fees-total'), '2390,000');
});

test('AC-15, AC-20, AC-41: plan not active, price missing, read-only accountant', async ({
  page,
}) => {
  await plan({ status: 'DRAFT' });
  await login(page, DIRECTOR_E1, fees(YASSINE));
  await expect(page.getByTestId('fees-draft')).toContainText(
    'Les tarifs ne sont pas encore actifs',
  );
  // A subscription is accepted and charged at the activation.
  await openDialog(page, 'subscription-add', 'add-subscription');
  await expect(page.getByTestId('sub-draft')).toBeVisible();
  await page.getByTestId('add-subscription-save').click();
  await expect(page.getByTestId('subscription')).toHaveCount(1);

  await plan({ withoutTuition: ['5B'] });
  await page.reload();
  await expect(page.getByTestId('fees-price-missing')).toContainText('Tarif manquant.');
  await expect(page.getByRole('link', { name: 'Ajouter le prix' })).toBeVisible();

  await switchUser(page, ACCOUNTANT_E1, fees(YASSINE));
  await expect(page.getByTestId('fees-total')).toBeVisible();
  for (const id of ['subscription-add', 'subscription-end', 'discount-give', 'first-month-edit'])
    await expect(page.getByTestId(id)).toHaveCount(0);
  await expect(page.getByTestId('tab-history')).toHaveCount(0);
});

test('AC-16, AC-27, AC-30, AC-42: family totals, staff mark, then "À vérifier"', async ({
  page,
}) => {
  await plan();
  await login(page, DIRECTOR_E1, `/fr/families/${FAMILY_BEN_SALAH}`);
  await expect(page.getByTestId('family-fee-child')).toHaveCount(3);
  // Amine is in another school: a name, no amount, and the total says so.
  await expect(page.getByTestId('family-fee-other')).toHaveText('Autre établissement');
  await expect(page.getByTestId('family-balance')).toContainText(
    'Reste à payer, votre établissement',
  );
  const left = page.getByTestId('family-balance-left');
  await expectDigits(left, '5620,000');
  await expect(page.getByTestId('family-late')).toContainText('En retard aujourd’hui');
  await expect(page.getByTestId('year-strip')).toHaveCount(2);
  await expect(page.getByTestId('strip-2027-01').first()).toContainText('280');

  await openDialog(page, 'staff-mark-open', 'staff-dialog');
  await expect(page.getByTestId('staff-rules')).toContainText('20 %');
  await page.getByTestId('staff-from').selectOption('2027-01');
  await page.getByTestId('staff-dialog-save').click();
  await expect(page.getByTestId('staff-mark-text')).toHaveText('Oui, depuis janvier 2027.');
  // Yassine 6 × 56, Mariem 6 × 28 (20 % instead of 10 %)
  await expectDigits(left, '5116,000');

  await openDialog(page, 'staff-unmark', 'staff-unmark-dialog');
  await page.getByTestId('staff-unmark-dialog-confirm').click();
  await expect(page.getByTestId('staff-mark-text')).toContainText('Non.');
  await expectDigits(left, '5116,000'); // nothing stops by itself

  await page.goto('/fr');
  await expect(page.getByTestId('home-fee-reviews-count')).toHaveText('2');
  await page.getByTestId('home-fee-reviews').getByRole('link').click();
  await expect(page.getByTestId('review-item')).toHaveCount(2);
  await expect(page.getByTestId('review-item').first()).toContainText('Remise personnel 20 %');

  // KEEP can be undone.
  await page.getByTestId('review-keep').first().click();
  await expect(page.getByTestId('review-done')).toContainText('Rien ne change pour Yassine');
  await expect(page.getByTestId('review-item')).toHaveCount(1);
  await page.getByTestId('review-undo').click();
  await expect(page.getByTestId('review-item')).toHaveCount(2);

  // END from a month, with the effect.
  const yassine = page.getByTestId('review-item').filter({ hasText: 'Yassine' });
  await yassine.getByTestId('review-act').click();
  await page.getByTestId('end-discount-from').selectOption('2027-03');
  await expectDigits(page.getByTestId('effect-difference'), '+224,000'); // 4 × 56
  await page.getByTestId('end-discount-save').click();
  await expect(page.getByTestId('review-item')).toHaveCount(1);
});

test('rule 4, APPLY: past amounts cancelled, new price, staff discount of another school', async ({
  page,
}) => {
  await plan();
  const seed = (body: object) => stub('/__stub/fee-review', body);
  await seed({
    type: 'DUE_AFTER_DEPARTURE',
    studentId: AHMED,
    months: ['2026-11', '2026-12'],
    eventDate: '2026-10-12',
  });
  await seed({
    type: 'DUE_AFTER_LEVEL_CHANGE',
    studentId: MARIEM,
    months: ['2026-12'],
    eventDate: '2026-12-01',
  });
  await seed({ type: 'STAFF_MARK_ADDED', studentId: YASSINE, eventDate: '2027-02-01' });
  await login(page, OWNER, '/fr/fee-reviews');
  const item = (type: string) => page.locator(`[data-testid=review-item][data-type=${type}]`);

  await expect(item('DUE_AFTER_DEPARTURE')).toContainText('Départ le 12 octobre 2026');
  await expect(item('DUE_AFTER_DEPARTURE')).toContainText('novembre, décembre');
  await openDialog(page, item('DUE_AFTER_DEPARTURE').getByTestId('review-act'), 'end-due');
  await expectDigits(page.getByTestId('due-total'), '560,000');
  await page.getByTestId('end-due-save').click();
  await expect(item('DUE_AFTER_DEPARTURE')).toHaveCount(0);

  await expect(item('DUE_AFTER_LEVEL_CHANGE').getByTestId('review-act')).toHaveText(
    'Appliquer le nouveau prix',
  );

  await openDialog(page, item('STAFF_MARK_ADDED').getByTestId('review-act'), 'apply-staff');
  await expect(page.getByTestId('apply-from')).toHaveValue('2027-02'); // month of the mark
  await page.getByTestId('apply-staff-save').click();
  await expect(item('STAFF_MARK_ADDED')).toHaveCount(0);
  await page.goto(fees(YASSINE));
  await expect(page.getByTestId('discount')).toContainText('20 % Remise personnel');

  await switchUser(page, SECRETARY_E1, '/fr/fee-reviews');
  await expect(page.getByTestId('reviews-restricted')).toBeVisible();
  await page.goto('/fr');
  await expect(page.getByTestId('home-dashboard')).toBeVisible();
  await expect(page.getByTestId('home-fee-reviews')).toHaveCount(0);
});

test('AC-22, AC-23: subscribers of a service, several at once; then it cannot be closed', async ({
  page,
}) => {
  await plan();
  await login(page, SECRETARY_E1, '/fr');
  await page.getByTestId('nav-services').click();
  await expect(page.getByTestId('services-title')).toHaveText('Cantine');
  await expect(page.getByTestId('service-summary')).toContainText('par mois');
  await openDialog(page, 'service-add-students', 'subscribe-many');
  await expect(page.getByTestId('many-candidate')).toHaveCount(8); // enrolled students only
  await page.getByTestId('subscribe-many-save').click();
  await expect(page.getByTestId('many-none')).toBeVisible();
  await page.getByTestId('many-from').selectOption('2026-12');
  await page.getByTestId('many-group').selectOption({ label: '7ème année de base' });
  await expect(page.getByTestId('many-candidate')).toHaveCount(2);
  await page.getByTestId('many-all').click();
  await page.getByTestId('many-group').selectOption('');
  await page.getByTestId('many-search').fill('hammami');
  await expect(page.getByTestId('many-candidate')).toHaveCount(1);
  await page.getByTestId('many-candidate').check();
  await expect(page.getByTestId('subscribe-many-save')).toHaveText('Ajouter (3)');
  await page.getByTestId('subscribe-many-save').click();
  await expect(page.getByTestId('subscriber')).toHaveCount(3);
  await expect(page.getByTestId('service-summary')).toContainText('3 élèves ce mois');

  await page.getByTestId('service-search').fill('ferch');
  await expect(page.getByTestId('subscriber')).toHaveCount(1);
  await page.getByTestId('service-search').fill('');
  await page.getByTestId('service-class').selectOption('5B1');
  await expect(page.getByTestId('subscriber')).toHaveCount(1);
  await page.getByTestId('subscriber-end').click();
  await expect(page.getByTestId('sub-last')).toHaveValue('2026-12');
  await expectDigits(page.getByTestId('effect-removed'), '−540,000');
  await page.getByTestId('end-subscription-save').click();
  await expect(page.getByTestId('subscriber')).toContainText('décembre 2026');

  await switchUser(page, ACCOUNTANT_E1, '/fr/services');
  await expect(page.getByTestId('subscriber')).toHaveCount(3);
  await expect(page.getByTestId('service-add-students')).toHaveCount(0);
  await expect(page.getByTestId('subscriber-end')).toHaveCount(0);

  await switchUser(page, DIRECTOR_E1, `/fr/settings/establishments/${E1}/services`);
  await openDialog(page, page.getByTestId('service-edit').first(), 'service-dialog');
  await page.getByTestId('service-toggle').click();
  await expect(page.getByTestId('service-dialog')).toContainText(
    'Des élèves sont abonnés à ce service : arrêtez d’abord leurs abonnements.',
  );
});

test('AC-31 to AC-34: the effect of a change of level, and what is sent', async ({ page }) => {
  await plan();
  await login(page, DIRECTOR_E1, `/fr/students/${MARIEM}`);
  await openDialog(page, 'change-class', 'change-class-dialog');
  await expect(page.getByTestId('effect-same-level')).toBeVisible();
  // The same price everywhere: nothing changes, and it says so.
  await page.getByTestId('cc-level').selectOption({ label: '8ème année de base' });
  await expectDigits(page.getByTestId('effect-difference'), '0,000');
  await expect(page.getByTestId('cc-fees-from')).toHaveValue('');
  await page.getByTestId('cc-fees-from').selectOption('2026-11');
  await page.getByTestId('cc-class-none').check();
  await page.getByTestId('cc-save').click();
  await expect(page.getByTestId('done-status')).toBeVisible();
  const { placement } = (await stub('/__stub/moves')) as { placement: Record<string, unknown> };
  expect(placement.feesFromMonth).toBe('2026-11');

  // A secretary changes the level; the first month is not theirs to choose.
  await switchUser(page, SECRETARY_E1, `/fr/students/${YASSINE}`);
  await openDialog(page, 'change-class', 'change-class-dialog');
  await page.getByTestId('cc-level').selectOption({ label: '6ème année de base' });
  await expect(page.getByTestId('effect-difference')).toBeVisible();
  await expect(page.getByTestId('cc-fees-from')).toHaveCount(0);
});

test('AC-37, AC-39: archive shows what stays due; the cancel of an enrollment is refused', async ({
  page,
}) => {
  await plan();
  await login(page, SECRETARY_E1, fees(YASSINE));
  await subscribeTo(page, '2026-12');
  await page.getByTestId('tab-file').click();
  await openDialog(page, 'change-class', 'change-class-dialog');
  await page.getByTestId('cc-cancel-enrollment').click();
  await expect(page.getByTestId('cancel-blocked')).toContainText('cet élève a un abonnement');
  await expect(page.getByTestId('cancel-enrollment-dialog-confirm')).toHaveCount(0);
  await page.getByTestId('cancel-enrollment-dialog').getByRole('button').first().click();
  await page.keyboard.press('Escape');

  await openMore(page, 'action-archive');
  await expectDigits(page.getByTestId('effect-stays').locator('..').locator('dd'), '1360,000'); // 150 + 4 × 280 + 90
  await expectDigits(page.getByTestId('effect-cancelled'), '2220,000');
  await expect(page.getByTestId('effect-subscriptions')).toHaveText('1');
  await page.getByTestId('archive-reason-LEFT').check();
  await page.getByTestId('archive-confirm').click();
  await expect(page.getByTestId('archived-banner')).toBeVisible();
  await page.getByTestId('tab-fees').click();
  await expect(page.getByTestId('fees-ended')).toBeVisible();
  await expectDigits(page.getByTestId('fees-total'), '1360,000');
  const months = page.getByTestId('year-strip').getByRole('listitem');
  await expect(months.last()).toContainText('déc.');
  await expect(page.getByTestId('subscription-add')).toHaveCount(0);
});

test('AC-35: moved to another school: the old one still sees what is due, the family too', async ({
  page,
}) => {
  await plan();
  await login(page, SECRETARY_E1, fees(YASSINE));
  await subscribeTo(page, '2026-12');
  await switchUser(page, OWNER, `/fr/students/${YASSINE}`);
  await openMore(page, 'action-establishment');
  await page.getByTestId('est-new').selectOption({ index: 1 });
  await expectDigits(page.getByTestId('effect-stays'), '1360,000');
  await page.getByTestId('establishment-confirm').click();
  await expect(page.getByTestId('done-status')).toBeVisible();
  await page.goto(`/fr/families/${FAMILY_BEN_SALAH}`);
  await expect(page.getByTestId('family-fee-former')).toContainText(
    'Encore dû à École Les Oliviers',
  );
  await expectDigits(page.getByTestId('family-fees-total'), '4030,000'); // 1360 + 2670

  // The secretary of the old school: no file any more, but the amounts.
  await switchUser(page, SECRETARY_E1, '/fr/services');
  await page.getByTestId('subscriber').getByRole('link').click();
  await expect(page.getByTestId('former-title')).toHaveText('Frais de Yassine Ben Salah');
  await expectDigits(page.getByTestId('fees-total'), '1360,000');
  for (const id of ['subscription-add', 'installment-correct', 'first-month-edit', 'tab-file'])
    await expect(page.getByTestId(id)).toHaveCount(0);
  // Somebody still here: their own page.
  await page.goto(`/fr/student-fees/${E1}/${YEAR}/${MARIEM}`);
  await expect(page).toHaveURL(new RegExp(`/fr/students/${MARIEM}\\?tab=fees`));
  await page.goto(`/fr/student-fees/${E1}/${YEAR}/0193b1c2-7a00-7000-8000-000000000cff`);
  await expect(page.getByTestId('fees-total')).toHaveCount(0);
});

test('AC-38: restoring reminds of the subscriptions', async ({ page }) => {
  await plan();
  await login(page, DIRECTOR_E1, `/fr/students/${YASSINE}`);
  await openMore(page, 'action-archive');
  await page.getByTestId('archive-reason-LEFT').check();
  await page.getByTestId('archive-confirm').click();
  await openDialog(page, 'student-restore', 'restore-dialog');
  await expect(page.getByTestId('restore-subscriptions')).toContainText('ne reprennent pas');
  await page.getByTestId('restore-dialog-confirm').click();
  await expect(page.getByTestId('done-status')).toContainText('Pensez à ses abonnements');
});

test('AC-33: a ticked fee is in the total, before and after', async ({ page }) => {
  await plan();
  await login(page, DIRECTOR_E1, '/fr/fee-plan');
  // Registration: 180 from September in 8ème instead of 150.
  const registration = page.locator('[data-testid=fee-row][data-kind=REGISTRATION]');
  await openDialog(page, registration.getByTestId('fee-edit'), 'fee-dialog');
  await page.getByTestId('fee-from').selectOption('2026-09');
  await page.getByLabel('8ème année de base').fill('180');
  await expect(page.getByTestId('fee-save')).toBeEnabled();
  await page.getByTestId('fee-save').click();
  await expect(page.getByTestId('fee-dialog')).toHaveCount(0);

  await page.goto(`/fr/students/${MARIEM}`);
  await openDialog(page, 'change-class', 'change-class-dialog');
  await page.getByTestId('cc-level').selectOption({ label: '8ème année de base' });
  await expectDigits(page.getByTestId('effect-total'), '2670,000→2670,000');
  await page.getByTestId('once-fee').check();
  await expectDigits(page.getByTestId('effect-total'), '2670,000→2700,000');
  await page.getByTestId('cc-class-none').check();
  await page.getByTestId('cc-save').click();
  await expect(page.getByTestId('done-status')).toBeVisible();
  await page.goto(fees(MARIEM));
  await expectDigits(page.getByTestId('fees-total'), '2700,000');
});

test('AC-6, AC-10: a service out of the plan has its name; a planned price stays', async ({
  page,
}) => {
  const CANTEEN = '0193b1c2-7a00-7000-8000-000000000901';
  await plan({ status: 'DRAFT', withoutServices: [CANTEEN] });
  await login(page, DIRECTOR_E1, fees(YASSINE));
  await openDialog(page, 'subscription-add', 'add-subscription');
  await page.getByTestId('add-subscription-save').click();
  await expect(page.getByTestId('subscription')).toHaveCount(1);
  await page.goto('/fr/fee-plan/activate');
  await expect(page.getByTestId('activate-missing')).toContainText('Cantine : 1 élève');

  await plan({ planned: { '8B': { amount: '330.000', fromMonth: '2027-03' } } });
  await page.goto('/fr/fee-plan');
  const tuition = page.locator('[data-testid=fee-row][data-kind=TUITION]');
  await openDialog(page, tuition.getByTestId('fee-edit'), 'fee-dialog');
  await expect(page.getByTestId('fee-price-planned')).toContainText('330,000');
  await page.getByLabel('7ème année de base').fill('290');
  await expect(page.getByTestId('effect-students')).toHaveText('2'); // 8ème is not touched
  await page.getByTestId('fee-save').click();
  await expect(page.getByTestId('fee-dialog')).toHaveCount(0);
  await openDialog(page, tuition.getByTestId('fee-edit'), 'fee-dialog');
  await expect(page.getByTestId('fee-price-planned')).toContainText('330,000');
});

test('AC-12, AC-15: the registration shows the price of the level', async ({ page }) => {
  await plan({ withoutTuition: ['2B'] });
  await login(page, SECRETARY_E1, '/fr/students/new');
  await expect(page.getByTestId('s-level')).toBeVisible();
  await expect(page.getByTestId('level-prices')).toHaveCount(0);
  await page.getByTestId('s-level').selectOption({ label: '5ème année de base' });
  await expect(page.getByTestId('level-prices')).toContainText(
    'Scolarité, par mois, à partir de décembre',
  );
  await expect(page.getByTestId('level-prices')).toContainText('150,000');
  await page.getByTestId('s-level').selectOption({ label: '2ème année de base' });
  await expect(page.getByTestId('level-missing')).toContainText('L’inscription est possible.');
});

test('home: the plan to activate, for OWNER and DIRECTOR', async ({ page }) => {
  await plan({ status: 'DRAFT' });
  await login(page, DIRECTOR_E1, '/fr');
  await expect(page.getByTestId('home-fee-plan')).toContainText(
    '8 élèves n’ont pas encore d’échéances.',
  );
  await page.getByTestId('home-fee-plan').getByRole('link').click();
  await expect(page.getByTestId('fee-plan-status')).toHaveText('Brouillon');

  await switchUser(page, SECRETARY_E1, '/fr');
  await expect(page.getByTestId('home-dashboard')).toBeVisible();
  await expect(page.getByTestId('home-fee-plan')).toHaveCount(0);
});

/** Nothing wider than the phone, and no accessibility error. */
async function check(page: Page) {
  // A button that fades in is read with a colour it does not keep.
  await settled(page);
  const wide = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(wide).toBeLessThanOrEqual(0);
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes[0].target}`)).toEqual([]);
}

for (const locale of ['fr', 'ar'] as const) {
  test.describe(`AC-45: ${locale}, phone`, () => {
    test.describe.configure({ timeout: 180_000 }); // several accessibility scans

    test.beforeEach(async ({ page }) => {
      await plan();
      await page.setViewportSize({ width: 375, height: 812 });
      await login(page, DIRECTOR_E1, fees(MARIEM, locale));
      await expect(page.getByTestId('fees-total')).toBeVisible();
    });

    const dialogs = [
      ['subscription-add', 'add-subscription'],
      ['subscription-end', 'end-subscription'],
      ['discount-give', 'individual-discount'],
      ['discount-end', 'end-discount'],
      ['installment-correct', 'correct-installment'],
      ['first-month-edit', 'first-month'],
    ];
    test('the fees of a student and their dialogs', async ({ page }) => {
      await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
      await subscribeTo(page, '2026-12');
      await check(page);
      for (const [opener, dialog] of dialogs) {
        const button = page.getByTestId(opener).filter({ visible: true }).first();
        await openDialog(page, button, dialog);
        await expect(page.locator('[data-testid=fee-effect][data-status=loading]')).toHaveCount(0);
        await check(page);
        await page.keyboard.press('Escape');
        await expect(page.getByTestId(dialog)).toHaveCount(0);
      }
    });

    test('family, services, "À vérifier"', async ({ page }) => {
      await page.goto(`/${locale}/families/${FAMILY_BEN_SALAH}`);
      await expect(page.getByTestId('family-balance')).toBeVisible();
      await expect(page.getByTestId('staff-mark-open')).toBeEnabled();
      await check(page);
      await openDialog(page, 'staff-mark-open', 'staff-dialog');
      await check(page);

      await page.goto(`/${locale}/services`);
      await openDialog(page, 'service-add-students', 'subscribe-many');
      await page.getByTestId('many-candidate').first().check();
      await check(page);
      await page.getByTestId('subscribe-many-save').click();
      await expect(page.getByTestId('subscriber')).toHaveCount(1);
      await check(page);

      await stub('/__stub/fee-review', {
        type: 'DUE_AFTER_DEPARTURE',
        studentId: AHMED,
        months: ['2026-11'],
        eventDate: '2026-10-12',
      });
      await page.goto(`/${locale}/fee-reviews`);
      await expect(page.getByTestId('review-act')).toBeEnabled();
      await check(page);
      await openDialog(page, 'review-act', 'end-due');
      await check(page);
    });
  });
}
