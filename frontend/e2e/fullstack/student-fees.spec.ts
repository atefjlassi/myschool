import { expect, type Locator, type Page, test } from '@playwright/test';
import { choose } from '../helpers';
import { fillGuardian, fillStudent, openDialog, openMore, studentIdOf } from '../students-helpers';
import { keycloakLogin } from './helpers';

// F-104 on the real stack: a plan activated, two brothers registered, then each fee action, with the
// amounts of the page compared with the effect the server announced. New families per run; the plan
// is created and activated once, then reused.
test.setTimeout(240_000);
test.use({ actionTimeout: 15_000 });

/** `"1 420,000 DT"` → 1420000 millimes. */
const millimes = (text: string | null) => {
  const m = /(-|−)?([\d\s\u00a0\u202f]+),(\d{3})/.exec(text ?? '');
  if (!m) throw new Error(`No amount in "${text}"`);
  return Number(m[2].replace(/\D/g, '') + m[3]) * (m[1] ? -1 : 1);
};
const amount = async (target: Locator) => {
  await expect(target).toBeVisible();
  return millimes(await target.textContent());
};
const total = (page: Page) => amount(page.getByTestId('fees-total'));

/** Confirms a dialog and checks that the total moved by the difference it announced. */
async function confirm(page: Page, dialog: string) {
  const before = await total(page);
  await expect(page.locator('[data-testid=fee-effect][data-status=ready]')).toBeVisible();
  const removed = page.getByTestId('effect-removed');
  const difference = await amount(
    (await removed.count()) > 0
      ? removed
      : page.getByTestId('fee-effect').getByTestId('effect-difference'),
  );
  expect(difference).not.toBe(0);
  await page.getByTestId(`${dialog}-save`).click();
  await expect(page.getByTestId(dialog)).toHaveCount(0);
  await expect.poll(() => total(page), { timeout: 15_000 }).toBe(before + difference);
}

async function activePlan(page: Page) {
  await page.goto('/fr/fee-plan');
  await expect(page.getByTestId('fee-plan-page')).toBeVisible();
  if (await page.getByTestId('fee-plan-empty').isVisible()) {
    await expect(page.getByTestId('fee-plan-start')).toBeEnabled();
    await page.getByTestId('fee-plan-start').click();
  }
  await expect(page.getByTestId('fee-plan-status')).toBeVisible();
  if ((await page.getByTestId('fee-plan-status').textContent()) === 'Brouillon') {
    const rows = page.getByTestId('fee-row');
    const n = await rows.count();
    for (let i = 0; i < n; i++) {
      const kind = await rows.nth(i).getAttribute('data-kind');
      const price = kind === 'TUITION' ? '280' : kind === 'REGISTRATION' ? '150' : '90';
      // An earlier run stopped half-way.
      if ((await rows.nth(i).textContent())?.includes(`${price},000`)) continue;
      await openDialog(page, rows.nth(i).getByTestId('fee-edit'), 'fee-dialog');
      await page.getByTestId('fee-same').fill(price);
      await page.getByTestId('fee-copy-all').click();
      await page.getByTestId('fee-save').click();
      await expect(page.getByTestId('fee-dialog')).toHaveCount(0);
      // The page has the new version of the plan: the next save would be refused before that.
      await expect(rows.nth(i).getByTestId('fee-price').first()).toHaveText(`${price},000`);
    }
    await openDialog(page, 'rules-edit-sibling', 'rules-dialog');
    await page.getByTestId('rule-rank2').fill('10');
    await page.getByTestId('rules-save').click();
    await expect(page.getByTestId('rules-dialog')).toHaveCount(0);
    // The page has the new version of the plan before the next save.
    await expect(page.getByTestId('discount-sibling')).toContainText('10 %');
    await openDialog(page, 'rules-edit-staff', 'rules-dialog');
    await page.getByTestId('rule-staff').fill('20');
    await page.getByTestId('rules-save').click();
    await expect(page.getByTestId('rules-dialog')).toHaveCount(0);
    await expect(page.getByTestId('discount-staff')).toContainText('20 %');
    await page.getByTestId('fee-plan-review').click();
    await expect(page.getByTestId('activate-save')).toBeEnabled();
    await page.getByTestId('activate-save').click();
    await expect(page.getByTestId('activate-done')).toBeVisible();
  }
}

test('plan → registration → subscription, discount, correction → family → review → archive', async ({
  page,
}) => {
  const stamp = String(Date.now()).slice(-7);
  await page.goto('/fr');
  await keycloakLogin(page, 'owner.a@myschool.local');
  await expect(page.getByTestId('home-dashboard')).toBeVisible();
  await activePlan(page);

  // Registration: the price of the level, then the fees exist at once (AC-12).
  await page.goto('/fr/students/new');
  await expect(page.getByTestId('registration-fields')).toBeEnabled();
  await fillGuardian(page, 0, {
    phone: `5${stamp}`,
    relationship: 'MOTHER',
    lastNameFr: 'Mejri',
    firstNameFr: 'Salma',
  });
  await fillStudent(page, { lastNameFr: 'Mejri', firstNameFr: 'Aya', gender: 'FEMALE' });
  await choose(page.getByTestId('s-level'), { label: '6ème année de base' });
  await expect(page.getByTestId('level-prices')).toContainText('280,000');
  await page.getByTestId('registration-save').click();
  const aya = await studentIdOf(page);
  const ayaFees = `/fr/students/${aya}?tab=fees`;
  await page.goto(ayaFees);
  const first = await total(page);
  expect(first).toBeGreaterThan(280_000);

  // The brother gets the sibling discount (AC-25).
  await page.goto(`/fr/students/${aya}`);
  const family = await page.locator('a[href*="/families/"]').first().getAttribute('href');
  const familyId = /families\/([0-9a-f-]{36})/.exec(family!)![1];
  await page.goto(`/fr/students/new?familyId=${familyId}`);
  await fillStudent(page, { lastNameFr: 'Mejri', firstNameFr: 'Omar', gender: 'MALE' });
  await choose(page.getByTestId('s-level'), { label: '6ème année de base' });
  await page.getByTestId('registration-save').click();
  await expect(page.getByTestId('done-status')).toContainText('Inscription enregistrée');
  const omar = await studentIdOf(page);
  await page.getByTestId('tab-fees').click();
  await expect(page.getByTestId('discount')).toContainText('Remise fratrie');
  expect(await total(page)).toBeLessThan(first);

  // Subscription: added, ended (AC-18, AC-21).
  await openDialog(page, 'subscription-add', 'add-subscription');
  await confirm(page, 'add-subscription');
  await openDialog(page, 'subscription-end', 'end-subscription');
  await choose(page.getByTestId('sub-last'), { index: 1 });
  await confirm(page, 'end-subscription');

  // Individual discount for both, ended for one; one corrected amount (AC-28, AC-40).
  await openDialog(page, 'discount-give', 'individual-discount');
  await page.getByTestId('discount-value').fill('25');
  await page.getByTestId('discount-sibling').check();
  await page.getByTestId('discount-reason').fill('Accord avec la direction');
  await expect(page.locator('[data-testid=child-effect][data-status=ready]')).toBeVisible();
  await confirm(page, 'individual-discount');
  const individual = page.getByTestId('discount').filter({ hasText: 'Remise individuelle' });
  await openDialog(page, individual.getByTestId('discount-end'), 'end-discount');
  await choose(page.getByTestId('end-discount-from'), { index: 2 });
  await confirm(page, 'end-discount');
  const correct = page.getByTestId('installment-correct').filter({ visible: true }).first();
  await openDialog(page, correct, 'correct-installment');
  await page.getByTestId('correct-amount').fill('100,5');
  await page.getByTestId('correct-reason').fill('Arrivée en fin de mois');
  await confirm(page, 'correct-installment');
  await expect(page.getByTestId('fees-installments')).toContainText('Montant corrigé');

  // An enrollment with a subscription is not cancelled (AC-39).
  await page.getByTestId('tab-file').click();
  await openDialog(page, 'change-class', 'change-class-dialog');
  await choose(page.getByTestId('cc-level'), { label: '5ème année de base' });
  await expect(page.getByTestId('effect-total')).toBeVisible();
  await page.getByTestId('cc-cancel-enrollment').click();
  await expect(page.getByTestId('cancel-blocked')).toBeVisible();

  // Family: totals, staff mark, then its removal goes to "À vérifier" (AC-27, AC-30).
  await page.goto(`/fr/families/${familyId}`);
  await expect(page.getByTestId('family-fee-child')).toHaveCount(2);
  await openDialog(page, 'staff-mark-open', 'staff-dialog');
  await expect(page.getByTestId('staff-rules')).toContainText('20 %');
  await page.getByTestId('staff-dialog-save').click();
  await expect(page.getByTestId('staff-mark-text')).toContainText('Oui, depuis');
  await openDialog(page, 'staff-unmark', 'staff-unmark-dialog');
  await page.getByTestId('staff-unmark-dialog-confirm').click();
  await expect(page.getByTestId('staff-mark-text')).toContainText('Non.');
  await page.goto('/fr/fee-reviews');
  const items = page
    .getByTestId('review-item')
    .filter({ has: page.locator(`a[href*="${omar}"], a[href*="${aya}"]`) });
  await expect(items).toHaveCount(2);
  await expect(items.first().getByTestId('review-keep')).toBeEnabled();
  await items.first().getByTestId('review-keep').click();
  await expect(items).toHaveCount(1);
  await page.getByTestId('review-undo').click();
  await expect(items).toHaveCount(2);
  await items.first().getByTestId('review-act').click();
  await expect(page.locator('[data-testid=fee-effect][data-status=ready]')).toBeVisible();
  await page.getByTestId('end-discount-save').click();
  await expect(items).toHaveCount(1);

  // Service page: the sister is added there (AC-22).
  await page.goto('/fr/services');
  await openDialog(page, 'service-add-students', 'subscribe-many');
  await page.getByTestId('many-search').fill('mejri');
  await expect(page.getByTestId('many-candidate').first()).toBeVisible();
  await page
    .getByTestId('many-candidates')
    .locator('label')
    .filter({ hasText: 'Mejri Aya' })
    .first()
    .getByRole('checkbox')
    .check();
  await page.getByTestId('subscribe-many-save').click();
  await expect(page.getByTestId('subscribe-many')).toHaveCount(0);
  await expect(
    page.getByTestId('subscriber').filter({ hasText: 'Mejri Aya' }).first(),
  ).toBeVisible();

  // Archive: what stays due is what the page shows after (AC-37). The Historique has the words.
  await page.goto(`/fr/students/${omar}`);
  await openMore(page, 'action-archive');
  const stays = await amount(page.getByTestId('effect-stays'));
  await page.getByTestId('archive-reason-LEFT').check();
  await page.getByTestId('archive-confirm').click();
  await expect(page.getByTestId('archived-banner')).toBeVisible();
  await page.getByTestId('tab-fees').click();
  await expect(page.getByTestId('fees-ended')).toBeVisible();
  expect(await total(page)).toBe(stays);
  await page.getByTestId('tab-history').click();
  // 20 lines a page, and each visit of the file is one.
  let history = '';
  for (let n = 1; ; n++) {
    await expect(page.getByTestId('history-table')).toBeVisible();
    await expect(page.getByTestId('pager-range')).toContainText(
      new RegExp(`^\\D*${(n - 1) * 20 + 1}\\D`),
    );
    history += await page.getByTestId('history-table').textContent();
    if ((await page.getByTestId('pager-next').count()) === 0) break;
    await page.getByTestId('pager-next').click();
  }
  for (const words of [
    'A ajouté un abonnement',
    'A arrêté un abonnement',
    'A donné une remise',
    'A arrêté une remise',
    'A corrigé une échéance',
  ])
    expect(history).toContain(words);
  expect(history).not.toContain('Autre action');
});
