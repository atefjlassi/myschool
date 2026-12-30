import { expect, type Locator, type Page } from '@playwright/test';
import { choose } from './helpers';

/** F-102 stub users and seed (e2e/stub/data.mjs, e2e/stub/students-seed.mjs). */
export const OWNER = 'owner.a@myschool.local';
export const DIRECTOR_E1 = 'director.a@stub.local';
export const SECRETARY_E1 = 'secretary.a@stub.local';
export const ACCOUNTANT_E1 = 'accountant.a@stub.local';

export const YASSINE = '0193b1c2-7a00-7000-8000-000000000c01';
export const AHMED = '0193b1c2-7a00-7000-8000-000000000c03';
export const MALEK = '0193b1c2-7a00-7000-8000-000000000c12';
export const AMINE_E2 = '0193b1c2-7a00-7000-8000-000000000c13';
export const FAMILY_BEN_SALAH = '0193b1c2-7a00-7000-8000-000000000a01';
export const FAMILY_CHAABANE = '0193b1c2-7a00-7000-8000-000000000a09';

const STUDENT_URL = /\/students\/([0-9a-f-]{36})(\?.*)?$/;

/** Fills the guardian card `i` of the registration form. */
export async function fillGuardian(
  page: Page,
  i: number,
  g: {
    phone?: string;
    relationship: string;
    lastNameFr?: string;
    firstNameFr?: string;
    lastNameAr?: string;
    firstNameAr?: string;
  },
) {
  if (g.phone) await page.getByTestId(`g${i}-phone`).fill(g.phone);
  await choose(page.getByTestId(`g${i}-relationship`), g.relationship);
  if (g.lastNameFr) await page.getByTestId(`g${i}-lastNameFr`).fill(g.lastNameFr);
  if (g.firstNameFr) await page.getByTestId(`g${i}-firstNameFr`).fill(g.firstNameFr);
  if (g.lastNameAr) await page.getByTestId(`g${i}-lastNameAr`).fill(g.lastNameAr);
  if (g.firstNameAr) await page.getByTestId(`g${i}-firstNameAr`).fill(g.firstNameAr);
}

export async function fillStudent(
  page: Page,
  s: {
    lastNameFr?: string;
    firstNameFr?: string;
    lastNameAr?: string;
    firstNameAr?: string;
    birthDate?: string;
    gender?: string;
  },
) {
  if (s.lastNameFr) await page.getByTestId('s-lastNameFr').fill(s.lastNameFr);
  if (s.firstNameFr) await page.getByTestId('s-firstNameFr').fill(s.firstNameFr);
  if (s.lastNameAr) await page.getByTestId('s-lastNameAr').fill(s.lastNameAr);
  if (s.firstNameAr) await page.getByTestId('s-firstNameAr').fill(s.firstNameAr);
  if (s.birthDate) await page.getByTestId('s-birthDate').fill(s.birthDate);
  if (s.gender) await choose(page.getByTestId('s-gender'), s.gender);
}

/** Waits for a student detail URL and returns its id. */
export async function studentIdOf(page: Page): Promise<string> {
  await expect(page).toHaveURL(STUDENT_URL);
  return STUDENT_URL.exec(page.url())![1];
}

/** Opens a dialog with its button; a click that lands before hydration does nothing: retry. */
export async function openDialog(page: Page, button: string | Locator, content: string) {
  const target = page.getByTestId(content);
  const opener = typeof button === 'string' ? page.getByTestId(button) : button;
  await expect(async () => {
    if (!(await target.isVisible())) await opener.click({ timeout: 1_000 });
    await expect(target).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
}

/** Opens the "Autres actions" menu (retries until hydrated). */
export async function openMore(page: Page, item: string) {
  await expect(async () => {
    await page.getByTestId('student-more').click();
    await expect(page.getByTestId(item)).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  await page.getByTestId(item).click();
}
