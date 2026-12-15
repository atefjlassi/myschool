import { type Browser, expect, type Page, test } from '@playwright/test';
import {
  completeKeycloakActions,
  createOrganization,
  INVITATION_LINK,
  inviteOwner,
  KEYCLOAK,
  KEYCLOAK_ACTION_LINK,
  keycloakLogin,
  linkIn,
  mailsTo,
  newPassword,
  uniqueEmail,
  waitForMail,
} from './helpers';

// F-004 AC-14..AC-16: "forgot password" through the real Keycloak + Mailpit, FR and AR, and the
// neutral answer for an unknown email. Each run creates its own users (via an invitation) so the
// dev users' passwords are never changed.

/** A Keycloak user with a password, created through the invitation flow in `language`. */
async function invitedUser(browser: Browser, language: 'fr' | 'ar') {
  const email = uniqueEmail(`reset.${language}`);
  const password = newPassword();
  const admin = await browser.newPage();
  await admin.goto('/auth/login');
  await keycloakLogin(admin, 'admin@myschool.local');
  await createOrganization(admin, `École Reset ${language} ${Date.now().toString(36)}`);
  const link = await inviteOwner(admin, email, language);
  await admin.close();

  const page = await browser.newPage();
  const invitationMail = await waitForMail(email, /.+/);
  expect(linkIn(invitationMail.Text, INVITATION_LINK)).toBe(link);
  await page.goto(link);
  await page.getByTestId('request-account').click();
  await expect(page.getByTestId('account-requested')).toBeVisible();
  const actionMail = await waitForMail(email, /.+/, { exclude: [invitationMail.ID] });
  await completeKeycloakActions(page, linkIn(actionMail.Text, KEYCLOAK_ACTION_LINK), password);
  await page.close();
  return { email, known: new Set([invitationMail.ID, actionMail.ID]) };
}

async function openForgotPassword(page: Page, locale: 'fr' | 'ar') {
  await page
    .context()
    .addCookies([{ name: 'NEXT_LOCALE', value: locale, url: 'http://localhost:3000' }]);
  await page.goto(`/${locale}`);
  await expect(page).toHaveURL(KEYCLOAK);
  await page.locator('a[href*="reset-credentials"]').click();
  await expect(page.locator('#username')).toBeVisible();
}

for (const locale of ['fr', 'ar'] as const) {
  test(`forgot password (${locale}): mail in the user's language → new password → login`, async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    const { email, known } = await invitedUser(browser, locale);
    const page = await browser.newPage();

    await openForgotPassword(page, locale);
    await page.locator('#username').fill(email);
    await page.locator('[type=submit]').first().click();
    const neutral = (await page.locator('body').innerText()).replace(/\s+/g, ' ');

    const mail = await waitForMail(email, /.+/, { exclude: [...known] });
    expect(mail.From).toMatchObject({ Address: 'no-reply@myschool.local', Name: 'MySchool' });
    if (locale === 'ar') expect(`${mail.Subject} ${mail.Text}`).toMatch(/[؀-ۿ]/);
    else expect(`${mail.Subject} ${mail.Text}`).toMatch(/mot de passe/i);
    console.log(`Reset mail (${locale}) subject: ${mail.Subject}`);

    const newOne = newPassword() + 'x';
    await completeKeycloakActions(page, linkIn(mail.Text, KEYCLOAK_ACTION_LINK), newOne);
    if (KEYCLOAK.test(page.url())) await keycloakLogin(page, email, newOne);
    await expect(page.getByTestId('header-organization')).toBeVisible();

    // AC-14: an unknown email gets the same neutral page and no mail.
    const other = await browser.newPage();
    await openForgotPassword(other, locale);
    const unknown = uniqueEmail('nobody');
    await other.locator('#username').fill(unknown);
    await other.locator('[type=submit]').first().click();
    expect((await other.locator('body').innerText()).replace(/\s+/g, ' ')).toBe(neutral);
    await other.waitForTimeout(3_000);
    expect(await mailsTo(unknown)).toEqual([]);
    await other.close();
    await page.close();
  });
}
