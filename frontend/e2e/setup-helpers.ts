import { expect, type Page } from '@playwright/test';

/** F-101 stub users (e2e/stub/data.mjs). */
export const FRESH_OWNER = 'owner.d@stub.local';
export const DIRECTOR_A1 = 'director.a@stub.local';
export const EST_A1 = '0193b1c2-7a00-7000-8000-000000000501';
export const EST_A2 = '0193b1c2-7a00-7000-8000-000000000502';

const ESTABLISHMENT_URL = /\/setup\/([0-9a-f-]{36})\//;

/** Establishment id of the current establishment step URL (waits for the navigation). */
export async function establishmentIdOf(page: Page): Promise<string> {
  await expect(page).toHaveURL(ESTABLISHMENT_URL);
  const match = ESTABLISHMENT_URL.exec(page.url());
  if (!match) throw new Error(`Not an establishment step: ${page.url()}`);
  return match[1];
}

export async function next(page: Page) {
  await page.getByTestId('wizard-next').click();
}

/** Step 1 with an AR legal name, then "Suivant". */
export async function fillOrganization(page: Page, legalNameAr = 'مدرسة النخيل') {
  await expect(page.getByTestId('legal-name-fr')).toHaveText('École Ennakhil');
  await page.locator('#legalNameAr').fill(legalNameAr);
  await next(page);
}

/** Step 2: one establishment with the given cycles (one per cycle when `split`). */
export async function addEstablishment(
  page: Page,
  input: { nameFr: string; nameAr?: string; cycles: string[]; split?: boolean },
) {
  await page.getByTestId('establishment-add').click();
  const dialog = page.getByTestId('establishment-dialog');
  await expect(dialog).toBeVisible();
  await dialog.locator('#est-nameFr').fill(input.nameFr);
  if (input.nameAr) await dialog.locator('#est-nameAr').fill(input.nameAr);
  for (const cycle of input.cycles) await dialog.getByTestId(`cycle-${cycle}`).check();
  if (input.split) await dialog.getByTestId('split-per-cycle').check();
  await dialog.getByTestId('establishment-submit').click();
  await expect(dialog).toBeHidden();
}

export const TERMS: Array<[string, string]> = [
  ['2026-09-15', '2026-12-19'],
  ['2027-01-04', '2027-03-13'],
  ['2027-03-29', '2027-06-30'],
];

/** Step 3 form values (does not submit). */
export async function fillYear(page: Page, terms: Array<[string, string]> = TERMS) {
  await page.locator('#year-label').fill('2026-2027');
  await page.locator('#year-startDate').fill('2026-09-15');
  await page.locator('#year-endDate').fill('2027-06-30');
  for (const [i, [start, end]] of terms.entries()) {
    await page.locator(`#term-${i}-startDate`).fill(start);
    await page.locator(`#term-${i}-endDate`).fill(end);
  }
}
