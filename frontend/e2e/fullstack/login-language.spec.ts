import { type Browser, expect, type Page, test } from '@playwright/test';
import { APP_URL, appPath, KEYCLOAK, keycloakLogin, mailsTo, waitForMail } from './helpers';

// F-007 AC-33…36 (spec §4, "CP4 rule after CP0") on the real stack. A language chosen with the
// Keycloak page's switch is stored as the user's Keycloak `locale` and arrives as the ID-token
// claim; /auth/callback compares it with the app preference read before any update.
// Every test that changes a dev user's language switches it back (both stores: the callback's
// PUT /me/preferred-locale also writes the Keycloak locale, G3 fallback).
test.describe.configure({ mode: 'serial' });

const ARABIC = /[\u0600-\u06FF]/;

async function freshPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ baseURL: APP_URL });
  return context.newPage();
}

/** On a Keycloak page: use the page's language switch and wait for the reload. */
async function chooseOnKeycloak(page: Page, locale: 'fr' | 'ar') {
  await expect(page).toHaveURL(KEYCLOAK);
  await page.locator(`a[hreflang="${locale}"]`).click();
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
}

async function localeCookie(page: Page): Promise<string | undefined> {
  const cookies = await page.context().cookies(APP_URL);
  return cookies.find((c) => c.name === 'NEXT_LOCALE')?.value;
}

/**
 * Restores a dev user to French in both stores: sign in choosing "Français" on the Keycloak page.
 * A claim `fr` against a preference `ar` is a switch, so the callback saves `fr` again.
 */
async function restoreFrench(browser: Browser, username: string) {
  const page = await freshPage(browser);
  await page.goto('/auth/login');
  await chooseOnKeycloak(page, 'fr');
  await keycloakLogin(page, username);
  await expect(page).toHaveURL((url) => url.origin === APP_URL && url.pathname.startsWith('/fr'));
  await page.context().close();
}

test('AC-34: /fr page → switch to العربية on Keycloak → app opens in Arabic (query kept), and back', async ({
  browser,
}) => {
  const user = 'teacher.b@myschool.local'; // stored locale fr in the app and in Keycloak
  const page = await freshPage(browser);
  try {
    await page.goto('/fr?from=f007');
    await expect(page).toHaveURL(KEYCLOAK);
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    await chooseOnKeycloak(page, 'ar');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await keycloakLogin(page, user);

    await expect(page).toHaveURL(appPath('/ar?from=f007'));
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.getByTestId('header-organization')).toBeVisible();
    expect(await localeCookie(page)).toBe('ar');

    // ar → fr: the preference is now ar; choosing Français on an Arabic login page lands in /fr.
    const back = await freshPage(browser);
    await back.goto('/ar');
    await expect(back.locator('html')).toHaveAttribute('lang', 'ar');
    await chooseOnKeycloak(back, 'fr');
    await keycloakLogin(back, user);
    await expect(back).toHaveURL(appPath('/fr'));
    await expect(back.locator('html')).toHaveAttribute('dir', 'ltr');
    expect(await localeCookie(back)).toBe('fr');
    await back.context().close();
  } finally {
    await page.context().close();
    // No-op when the second half ran (claim fr = preference fr); repairs a failed run otherwise.
    await restoreFrench(browser, user);
  }
});

test('AC-34/36: not switched → unchanged; ui_locales alone does not change the stored locale (CP0 5c)', async ({
  browser,
}) => {
  // teacher.a has `ar` in the app and in Keycloak. Opening /fr shows the French login page
  // (ui_locales=fr); signing in without touching the switch keeps the requested /fr page.
  const page = await freshPage(browser);
  await page.goto('/fr?from=f007');
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await keycloakLogin(page, 'teacher.a@myschool.local');
  await expect(page).toHaveURL(appPath('/fr?from=f007'));
  await page.context().close();

  // A second sign-in from /ar is also not a switch: the stored locale is still ar.
  const again = await freshPage(browser);
  await again.goto('/ar');
  await keycloakLogin(again, 'teacher.a@myschool.local');
  await expect(again).toHaveURL(appPath('/ar'));
  await again.context().close();
});

test('AC-35: a platform admin who chose العربية still opens the French console', async ({
  browser,
}) => {
  const page = await freshPage(browser);
  try {
    await page.goto('/auth/login');
    await chooseOnKeycloak(page, 'ar');
    await keycloakLogin(page, 'admin@myschool.local');
    await expect(page).toHaveURL(appPath('/fr/platform/organizations'));
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  } finally {
    await page.context().close();
    await restoreFrench(browser, 'admin@myschool.local');
  }
});

test('AC-33: reset e-mail language — stored locale, unless the language was chosen on the page (CP0 5a)', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const user = 'secretary.b@myschool.local'; // stored locale fr

  async function requestReset(chooseArabicOnPage: boolean) {
    const known = (await mailsTo(user)).map((m) => m.ID);
    const page = await freshPage(browser);
    // Arabic login page through ui_locales (the app's NEXT_LOCALE), not through the switch.
    await page.context().addCookies([{ name: 'NEXT_LOCALE', value: 'ar', url: APP_URL }]);
    await page.goto('/ar');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await page.locator('a[href*="reset-credentials"]').click();
    if (chooseArabicOnPage) {
      // Switch away and back so the choice is an explicit page choice (kc_locale).
      await chooseOnKeycloak(page, 'fr');
      await chooseOnKeycloak(page, 'ar');
    }
    await page.locator('#username').fill(user);
    await page.locator('#kc-reset-password-form [type=submit]').click();
    await expect(page.locator('#ms-alert')).toBeVisible();
    const mail = await waitForMail(user, /.+/, { exclude: known });
    await page.context().close();
    return mail;
  }

  const byUiLocales = await requestReset(false);
  console.log(`AC-33 ui_locales=ar, stored fr → subject: ${byUiLocales.Subject}`);
  expect(byUiLocales.Subject).not.toMatch(ARABIC);
  expect(byUiLocales.Text).not.toMatch(ARABIC);

  const byPageChoice = await requestReset(true);
  console.log(`AC-33 chosen ar on the page, stored fr → subject: ${byPageChoice.Subject}`);
  expect(byPageChoice.Subject).toMatch(ARABIC);

  // A reset request never changes the stored locale: a plain sign-in from /fr is not a switch.
  const page = await freshPage(browser);
  await page.goto('/fr');
  await keycloakLogin(page, user);
  await expect(page).toHaveURL(appPath('/fr'));
  await page.context().close();
});
