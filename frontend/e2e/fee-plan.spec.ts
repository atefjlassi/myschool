import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { animationsDone, choose, login, settled, stub } from './helpers';
import { ACCOUNTANT_E1, DIRECTOR_E1, openDialog, OWNER, SECRETARY_E1 } from './students-helpers';

// F-104 on the stub (e2e/stub/fee-plans.mjs): no plan at the start; 8 students are enrolled in E1
// since 15 September, in 2B, 4B, 5B, 7B and 8B.
test.beforeEach(async () => {
  await stub('/__stub/reset', {});
});

const row = (page: Page, kind: string) => page.locator(`[data-testid=fee-row][data-kind=${kind}]`);
const digits = (text: string | null) => (text ?? '').replace(/[^\d,−+-]/g, '');

async function start(page: Page) {
  await expect(page.getByTestId('fee-plan-empty')).toBeVisible();
  await expect(page.getByTestId('fee-plan-start')).toBeEnabled();
  await page.getByTestId('fee-plan-start').click();
  await expect(page.getByTestId('fee-plan-status')).toHaveText(/Brouillon|مسودة/);
}

/** The same price for every level. */
async function price(page: Page, kind: string, amount: string) {
  await openDialog(page, row(page, kind).getByTestId('fee-edit'), 'fee-dialog');
  await page.getByTestId('fee-same').fill(amount);
  await page.getByTestId('fee-copy-all').click();
  await page.getByTestId('fee-save').click();
  await expect(page.getByTestId('fee-dialog')).toHaveCount(0);
}

/** Months of the year have passed (F-110 AC-14): the whole year is charged. */
async function sinceSeptember(page: Page) {
  await expect(page.getByTestId('since-YEAR')).toBeEnabled();
  await page.getByTestId('since-YEAR').click();
}

test('AC-1..AC-7: from nothing to an active plan', async ({ page }) => {
  await login(page, DIRECTOR_E1, '/fr/fee-plan');
  await start(page);
  await expect(page.getByTestId('fee-row')).toHaveCount(4);

  // Activation is refused while a level with students has no tuition price.
  await price(page, 'REGISTRATION', '150');
  await page.getByTestId('fee-plan-review').click();
  await expect(page.getByTestId('activate-missing')).toContainText('2ème année de base : 2 élèves');
  await expect(page.getByTestId('activate-save')).toBeDisabled();
  await page.getByTestId('activate-back').click();

  await price(page, 'TUITION', '280,5');
  await expect(row(page, 'TUITION').getByTestId('fee-price').first()).toHaveText('280,500');
  await page.getByTestId('fee-plan-review').click();
  await expect(page.getByTestId('activate-complete')).toBeVisible();
  await sinceSeptember(page);
  await expect(page.getByTestId('activate-students')).toHaveText('8');
  // 8 × (150 + 10 × 280.5)
  expect(digits(await page.getByTestId('activate-toPay').textContent())).toBe('23640,000');
  await expect(page.getByTestId('activate-late')).toHaveCount(0);
  await expect(page.getByTestId('activate-save')).toBeEnabled();
  await page.getByTestId('activate-save').click();
  await expect(page.getByTestId('activate-done')).toContainText('8 élèves ont maintenant');
  await page.getByRole('link', { name: 'Retour aux tarifs' }).click();
  await expect(page.getByTestId('fee-plan-status')).toHaveText('Active');
  await expect(page.getByTestId('fee-plan-review')).toHaveCount(0);
});

async function activePlan(page: Page) {
  await login(page, DIRECTOR_E1, '/fr/fee-plan');
  await start(page);
  await price(page, 'TUITION', '280');
  await page.getByTestId('fee-plan-review').click();
  await sinceSeptember(page);
  await expect(page.getByTestId('activate-save')).toBeEnabled();
  await page.getByTestId('activate-save').click();
  await expect(page.getByTestId('activate-done')).toBeVisible();
  await page.getByRole('link', { name: 'Retour aux tarifs' }).click();
  await expect(page.getByTestId('fee-plan-status')).toHaveText('Active');
}

test('AC-10, AC-11: a new price from a month, seen before it is confirmed; then stopped', async ({
  page,
}) => {
  await activePlan(page);
  await openDialog(page, row(page, 'TUITION').getByTestId('fee-edit'), 'fee-dialog');
  await expect(page.getByTestId('fee-rhythm-TERM')).toBeDisabled();
  await expect(page.getByTestId('fee-save')).toBeDisabled();
  await choose(page.getByTestId('fee-from'), '2027-04');
  await page.getByTestId('fee-same').fill('300');
  await page.getByTestId('fee-copy-all').click();
  await expect(page.getByTestId('effect-students')).toHaveText('8');
  // 8 students × 3 months × 20
  expect(digits(await page.getByTestId('effect-difference').textContent())).toBe('+480,000');
  await page.getByTestId('fee-save').click();
  await expect(page.getByTestId('fee-dialog')).toHaveCount(0);
  await expect(row(page, 'TUITION').getByTestId('fee-price').first()).toContainText(
    // The amount is isolated (U+2066…U+2069) so that its digits keep their order in Arabic.
    /avant avril : \u2066?280,000/,
  );

  // The canteen has nobody: it can be deleted. The tuition can only be stopped.
  await openDialog(page, row(page, 'SERVICE').first().getByTestId('fee-edit'), 'fee-dialog');
  await page.getByTestId('fee-delete').click();
  await page.getByTestId('fee-delete-dialog').getByRole('button', { name: 'Supprimer' }).click();
  await expect(row(page, 'SERVICE')).toHaveCount(1);
  await openDialog(page, row(page, 'TUITION').getByTestId('fee-edit'), 'fee-dialog');
  await page.getByTestId('fee-stop').click();
  await choose(page.getByTestId('fee-from'), '2027-06');
  await expect(page.getByTestId('effect-students')).toHaveText('8');
  await page.getByTestId('fee-save').click();
  await expect(row(page, 'TUITION')).toContainText('Arrêté à partir de juin 2027');
});

test('AC-24, AC-27, AC-3: automatic discounts, due day, and a new fee', async ({ page }) => {
  await login(page, OWNER, '/fr/fee-plan');
  await start(page);
  await openDialog(page, 'rules-edit-sibling', 'rules-dialog');
  await page.getByTestId('rule-rank2').fill('10');
  await page.getByTestId('rule-rank3').fill('150');
  await page.getByTestId('rules-save').click();
  await expect(page.locator('#rule-rank3-error')).toHaveText('Un nombre de 0 à 100.');
  await expect(page.getByTestId('rule-rank3')).toBeFocused();
  await page.getByTestId('rule-rank3').fill('15');
  await page.getByTestId('rules-save').click();
  await expect(page.getByTestId('rules-dialog')).toHaveCount(0);
  await expect(page.getByTestId('discount-sibling')).toContainText('3ème enfant15 %');
  await openDialog(page, 'rules-edit-staff', 'rules-dialog');
  await choose(page.getByTestId('rule-staff-unit'), 'AMOUNT');
  await page.getByTestId('rule-staff').fill('50');
  await page.getByTestId('rules-save').click();
  await expect(page.getByTestId('rules-dialog')).toHaveCount(0);
  await expect(page.getByTestId('discount-sibling')).toContainText('2ème enfant10 %');
  await expect(page.getByTestId('discount-sibling')).toContainText('Sur : Scolarité');
  await expect(page.getByTestId('discount-staff')).toContainText('50 DT');

  await openDialog(page, 'dates-edit', 'dates-dialog');
  await page.getByTestId('dates-day').fill('31');
  await page.getByTestId('dates-save').click();
  await expect(page.locator('#dates-day-range')).toBeVisible();
  // Something was typed: closing asks first.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('leave-guard')).toBeVisible();
  await page.getByTestId('leave-guard').getByRole('button', { name: 'Continuer' }).click();
  await page.getByTestId('dates-day').fill('10');
  await page.getByTestId('dates-save').click();
  await expect(page.getByTestId('fee-plan-dates')).toContainText('10 de chaque mois');

  await openDialog(page, 'fee-add', 'fee-dialog');
  await page.getByTestId('fee-save').click();
  await expect(page.getByTestId('fee-nameFr')).toBeFocused();
  await page.getByTestId('fee-nameFr').fill('Sortie scolaire');
  await page.getByTestId('fee-price-input').first().fill('35');
  await page.getByTestId('fee-save').click();
  await expect(row(page, 'OTHER')).toContainText('Sortie scolaire');
  await expect(row(page, 'OTHER').getByTestId('fee-price').first()).toHaveText('35,000');
});

test('AC-13: students enrolled late, chosen one by one', async ({ page }) => {
  const LINA = '0193b1c2-7a00-7000-8000-000000000c04';
  await login(page, DIRECTOR_E1, `/fr/students/${LINA}`);
  await openDialog(page, 'enroll-student', 'change-class-dialog');
  await choose(page.getByTestId('cc-level'), { index: 1 });
  await page.getByTestId('cc-save').click();
  await expect(page.getByTestId('done-status')).toBeVisible();
  await page.goto('/fr/fee-plan');
  await start(page);
  await price(page, 'TUITION', '280');
  await page.getByTestId('fee-plan-review').click();
  await sinceSeptember(page);
  await expect(page.getByTestId('late-student')).toHaveCount(1);
  await expect(page.getByTestId('late-month')).toHaveCount(0);
  await page.getByTestId('late-EACH').check();
  await choose(page.getByTestId('late-month'), '2027-01');
  await page.getByTestId('activate-save').click();
  await expect(page.getByTestId('activate-done')).toContainText('9 élèves');
  const { request } = (await stub('/__stub/activation')) as { request: unknown };
  expect(request).toMatchObject({
    lateStudents: 'BILLING_START',
    firstMonths: [{ studentId: LINA, month: '2027-01' }],
  });
});

test('AC-41: SECRETARY and ACCOUNTANT read the prices only', async ({ page }) => {
  await login(page, SECRETARY_E1, '/fr');
  await page.getByTestId('nav-feePlan').click();
  await expect(page.getByTestId('fee-plan-empty')).toContainText('Le promoteur ou le directeur');
  await expect(page.getByTestId('fee-plan-start')).toHaveCount(0);
  await page.context().clearCookies();

  await activePlan(page);
  // The menu still loads its pages ahead: without a session, each one would start another login.
  await page.goto('about:blank');
  await page.context().clearCookies();
  await login(page, ACCOUNTANT_E1, '/fr/fee-plan');
  await expect(row(page, 'TUITION').getByTestId('fee-price').first()).toHaveText('280,000');
  await expect(page.getByTestId('fee-edit')).toHaveCount(0);
  await expect(page.getByTestId('fee-add')).toHaveCount(0);
  await page.goto('/fr/fee-plan/activate');
  await expect(page.getByTestId('activate-restricted')).toBeVisible();
});

test('somebody else changed the plan: a message, and the typed values stay', async ({ page }) => {
  await login(page, DIRECTOR_E1, '/fr/fee-plan');
  await start(page);
  await openDialog(page, 'dates-edit', 'dates-dialog');
  await page.getByTestId('dates-day').fill('12');
  const base =
    '/api/v1/establishments/0193b1c2-7a00-7000-8000-000000000501/academic-years/0193b1c2-7a00-7000-8000-000000000601/fee-plan';
  await stub('/__stub/fail', {
    method: 'PATCH',
    path: base,
    status: 409,
    code: 'resource.conflict',
  });
  await page.getByTestId('dates-save').click();
  await expect(page.getByTestId('fee-plan-error')).toBeVisible();
  await expect(page.getByTestId('dates-day')).toHaveValue('12');
});

for (const locale of ['fr', 'ar'] as const) {
  test(`AC-45: ${locale}, phone: no sideways page scroll, no accessibility error`, async ({
    page,
  }) => {
    test.slow(); // five accessibility scans
    await page.setViewportSize({ width: 375, height: 812 });
    await login(page, DIRECTOR_E1, `/${locale}/fee-plan`);
    await start(page);
    await price(page, 'TUITION', '280');
    // The toast alone: with the pointer on it, it does not close during the scan.
    await page.getByTestId('fee-plan-saved').hover();
    await animationsDone(page);
    const toast = await new AxeBuilder({ page })
      .include('[data-sonner-toast]')
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    expect(toast.violations.map((v) => `${v.id}: ${v.nodes[0].target}`)).toEqual([]);
    await page.mouse.move(0, 0);
    const check = async () => {
      const wide = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(wide).toBeLessThanOrEqual(0);
      await settled(page);
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa'])
        .analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes[0].target}`)).toEqual([]);
    };
    await check();
    await openDialog(page, 'fee-add', 'fee-dialog');
    await check();
    await page.keyboard.press('Escape');
    await openDialog(page, 'rules-edit-sibling', 'rules-dialog');
    await check();
    await page.keyboard.press('Escape');
    await page.getByTestId('fee-plan-review').click();
    await expect(page.getByTestId('activate-page')).toBeVisible();
    await check();
  });
}
