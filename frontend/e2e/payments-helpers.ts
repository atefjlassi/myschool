import { expect, type Locator, type Page } from '@playwright/test';
import { login, ORG_A, stub } from './helpers';

// F-105 screens 1 to 7 on the stub (e2e/stub/payments.mjs). The family Ben Salah has the prices of the
// example of the spec: Yassine (00001) 280 a month, Mariem (00002) 252 with the canteen from October,
// 150 of registration each: 6 430 a year. Amine is in E2. The stub runs on the day of the machine.
export const E1 = '0193b1c2-7a00-7000-8000-000000000501';
export const E2 = '0193b1c2-7a00-7000-8000-000000000502';
export const YEAR = '0193b1c2-7a00-7000-8000-000000000601';
export const FAMILY_FERCHICHI = '0193b1c2-7a00-7000-8000-000000000a08';
export const RAYEN = '0193b1c2-7a00-7000-8000-000000000c11';
export const newPayment = (family: string, locale = 'fr') =>
  `/${locale}/payments/new?establishment=${E1}&family=${family}`;

export const prints = async () =>
  (await stub('/__stub/payments')) as {
    prints: Array<{ language: string; copy: string }>;
    keys: string[];
  };
export const seed = async (input: Record<string, unknown>) =>
  ((await stub('/__stub/payment', { establishmentId: E1, ...input })) as { id: string }).id;
export const paymentPage = (id: string, locale = 'fr') => `/${locale}/payments/${E1}/${id}`;
export const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

export const text = async (target: Locator) =>
  ((await target.textContent()) ?? '')
    .replace(/[\u2066-\u2069]/g, '')
    .replace(/[\u202f\u00a0]/g, ' ');
export const expectText = (target: Locator, value: string | RegExp) =>
  typeof value === 'string'
    ? expect.poll(() => text(target), { timeout: 10_000 }).toBe(value)
    : expect.poll(() => text(target), { timeout: 10_000 }).toMatch(value);

/** Another user: leave the page first, a refresh still running would start its own login. */
export async function switchUser(page: Page, username: string, path: string) {
  await page.goto('about:blank');
  await page.context().clearCookies();
  await login(page, username, path);
}

/** Types an amount once the form is ready. */
export async function typeCash(page: Page, amount: string) {
  await expect(page.getByTestId('payment-save')).toBeEnabled();
  await page.locator('[data-first]').fill(amount);
}

export async function addCheque(page: Page, c: { amount: string; number: string; date: string }) {
  const n = await page.getByTestId('means-row').count();
  await page.getByTestId('add-CHEQUE').click();
  const row = page.getByTestId('means-row').nth(n);
  await row.getByLabel('Montant').fill(c.amount);
  if (n === 0) await row.getByLabel('Banque').fill('BIAT');
  await row.getByLabel('Numéro').fill(c.number);
  await row.getByLabel('Date').fill(c.date);
  return row;
}

/** Every payment spec starts from the same school. */
export async function seedSchool() {
  await stub('/__stub/reset', {});
  await stub('/__stub/receipt-names', { organizationId: ORG_A, taxId: '0000000/X/A/M/000' });
  // Canteen of Mariem from October; no canteen for the others.
  await stub('/__stub/fee-plan', { establishmentId: E1, academicYearId: YEAR });
  await stub('/__stub/canteen', {
    studentId: '0193b1c2-7a00-7000-8000-000000000c02',
    from: '2026-10',
  });
}

/**
 * Before axe: a button that has just become active is still fading from grey, and axe would measure the
 * contrast in the middle of the fade.
 */
export const settled = (page: Page) =>
  page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().endTime !== Infinity)
        .map((a) => a.finished.catch(() => null)),
    ).then(() => undefined),
  );
