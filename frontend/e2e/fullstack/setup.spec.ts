import { expect, test } from '@playwright/test';
import {
  completeKeycloakActions,
  createOrganization,
  inviteOwner,
  KEYCLOAK,
  KEYCLOAK_ACTION_LINK,
  keycloakLogin,
  linkIn,
  newPassword,
  uniqueEmail,
  waitForMail,
} from './helpers';

// F-101 design §11 "full stack": the one real happy path. Admin creates an organization and
// invites its owner → the owner sets a password, accepts, lands in the wizard → completes every
// step with the real catalog → logout/login lands on home. A fresh organization per run keeps the
// spec repeatable and leaves the seeded owner.b invitation (manual test path) unused.
test('owner invitation → setup wizard with the real catalog → DONE → home', async ({ browser }) => {
  test.setTimeout(240_000);
  const stamp = Date.now().toString(36);
  const orgName = `École Setup ${stamp}`;
  const email = uniqueEmail('owner.setup');
  const password = newPassword();

  const admin = await browser.newPage();
  await admin.goto('/auth/login');
  await keycloakLogin(admin, 'admin@myschool.local');
  await expect(admin).toHaveURL(/\/fr\/platform\/organizations$/);
  await createOrganization(admin, orgName);
  const link = await inviteOwner(admin, email, 'fr');
  await admin.close();

  const page = await browser.newPage();
  const invitationMail = await waitForMail(email, /.+/);
  await page.goto(link);
  await page.getByTestId('request-account').click();
  await expect(page.getByTestId('account-requested')).toBeVisible();
  const actionMail = await waitForMail(email, /.+/, { exclude: [invitationMail.ID] });
  await completeKeycloakActions(page, linkIn(actionMail.Text, KEYCLOAK_ACTION_LINK), password);
  if (KEYCLOAK.test(page.url())) await keycloakLogin(page, email, password);
  await page.getByTestId('accept-invitation').click();
  await expect(page).toHaveURL(/\/fr\/setup\/organization$/);

  // 1. Organization.
  await expect(page.getByTestId('legal-name-fr')).toHaveText(orgName);
  await page.locator('#legalNameAr').fill('مدرسة الإعداد');
  await page.getByTestId('wizard-next').click();

  // 2. One establishment, primary cycle.
  await expect(page).toHaveURL(/\/fr\/setup\/establishments$/);
  await page.getByTestId('establishment-add').click();
  const dialog = page.getByTestId('establishment-dialog');
  await dialog.locator('#est-nameFr').fill(`${orgName} — Primaire`);
  await dialog.locator('#est-nameAr').fill('مدرسة الإعداد الابتدائية');
  await dialog.getByTestId('cycle-PRIMARY').check();
  await dialog.getByTestId('establishment-submit').click();
  await expect(page.getByTestId('establishment-card')).toHaveCount(1);
  await page.getByTestId('wizard-next').click();

  // 3. Academic year.
  await expect(page).toHaveURL(/\/academic-year$/);
  await page.locator('#year-label').fill('2026-2027');
  await page.locator('#year-startDate').fill('2026-09-15');
  await page.locator('#year-endDate').fill('2027-06-30');
  const terms = [
    ['2026-09-15', '2026-12-19'],
    ['2027-01-04', '2027-03-13'],
    ['2027-03-29', '2027-06-30'],
  ];
  for (const [i, [start, end]] of terms.entries()) {
    await page.locator(`#term-${i}-startDate`).fill(start);
    await page.locator(`#term-${i}-endDate`).fill(end);
  }
  await page.getByTestId('wizard-next').click();

  // 4. Levels from the real catalog (1B…6B pre-ticked).
  await expect(page).toHaveURL(/\/levels$/);
  await expect(page.getByTestId('level-check-PRIMARY_1')).toBeChecked();
  await page.getByTestId('wizard-next').click();

  // 5. Classes: one per level.
  await expect(page).toHaveURL(/\/classes$/);
  await page.getByTestId('generate-classes').click();
  await expect(page.getByTestId('generated-name-0')).toHaveValue('1B1');
  await page.getByTestId('wizard-next').click();

  // 6. Services.
  await expect(page).toHaveURL(/\/services$/);
  await page.getByTestId('suggestion-CANTEEN').click();
  await page.getByTestId('wizard-next').click();

  // 7. Done → home; a new login lands on home, not the wizard.
  await expect(page).toHaveURL(/\/fr\/setup\/done$/);
  await page.getByTestId('setup-finish').click();
  await expect(page).toHaveURL(/\/fr$/);
  await page.getByTestId('user-menu').click();
  await page.getByTestId('logout').click();
  await page.goto('/fr');
  if (KEYCLOAK.test(page.url())) await keycloakLogin(page, email, password);
  await expect(page).toHaveURL(/\/fr$/);
  await expect(page.getByTestId('home-welcome')).toBeVisible();
  await page.close();
});
