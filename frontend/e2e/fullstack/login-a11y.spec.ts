import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { KEYCLOAK, KEYCLOAK_ACTION_LINK, linkIn, mailsTo, REALM_URL, waitForMail } from './helpers';

// F-007 AC-41: axe on login, forgot password, choose password (with an error) and the error page,
// in FR and AR, at desktop and 390 px: no `serious` or `critical` violation (16 scans).
//
// Accepted exception (Gate 1b Q13): input borders use `gray-300`, below the 3:1 non-text contrast
// of WCAG 1.4.11. axe does not check non-text contrast of borders (its `color-contrast` rule is
// for text only), so nothing has to be excluded here: no rule is disabled and no selector is
// excluded. If a future axe version starts reporting it, exclude only that border check, here,
// with a pointer to Q13.

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: '390', width: 390, height: 844 },
] as const;

/** Scans the current page at both widths (resizing only: no reload, a POST result stays put). */
async function scan(page: Page, label: string) {
  for (const viewport of VIEWPORTS) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    const blocking = results.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => ({
        rule: v.id,
        impact: v.impact,
        targets: v.nodes.map((n) => n.target.join(' ')),
      }));
    expect(blocking, `${label} @ ${viewport.name}`).toEqual([]);
  }
}

for (const locale of ['fr', 'ar'] as const) {
  test(`AC-41 (${locale}): login and forgot password`, async ({ page }) => {
    await page.goto(`/${locale}`);
    await expect(page).toHaveURL(KEYCLOAK);
    await expect(page.locator('html')).toHaveAttribute('lang', locale);
    await scan(page, `login ${locale}`);

    await page.locator('a[href*="reset-credentials"]').click();
    await expect(page.locator('#kc-reset-password-form')).toBeVisible();
    await scan(page, `forgot ${locale}`);
  });

  test(`AC-41 (${locale}): error page (invalid link)`, async ({ browser }) => {
    // Without an auth session Keycloak ignores kc_locale/ui_locales on this URL and resolves the
    // language from its KEYCLOAK_LOCALE cookie, else Accept-Language (verified on 26.8.2).
    const context = await browser.newContext({ locale });
    const page = await context.newPage();
    await page.goto(`${REALM_URL}/login-actions/action-token?key=not-a-valid-token`);
    await expect(page.locator('html')).toHaveAttribute('lang', locale);
    await expect(page.locator('main h1')).toBeVisible();
    await scan(page, `error ${locale}`);
    await context.close();
  });
}

// The reset page opens in the user's stored locale. Switching language there (kc_locale) while
// Keycloak already knows the user stores the new locale at once, which would change a dev user's
// language: so each language uses a dev user already stored in it, and nothing is switched.
for (const [locale, user] of [
  ['fr', 'secretary.b@myschool.local'],
  ['ar', 'teacher.a@myschool.local'],
] as const) {
  test(`AC-41 (${locale}): choose password with an error`, async ({ page }) => {
    test.setTimeout(120_000);
    // A reset link for a dev user; no valid password is ever submitted, so nothing changes.
    const known = (await mailsTo(user)).map((m) => m.ID);
    await page.goto(`/${locale}`);
    await page.locator('a[href*="reset-credentials"]').click();
    await page.locator('#username').fill(user);
    await page.locator('#kc-reset-password-form [type=submit]').click();
    await expect(page.locator('#ms-alert')).toBeVisible();
    const mail = await waitForMail(user, /.+/, { exclude: known });
    await page.goto(linkIn(mail.Text, KEYCLOAK_ACTION_LINK));
    await expect(page.locator('#kc-passwd-update-form')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', locale);

    await page.locator('#password-new').fill('Abcdefghij-1');
    await page.locator('#password-confirm').fill('Abcdefghij-2');
    await page.locator('#kc-passwd-update-form [type=submit]').click();
    await expect(page.locator('#input-error-password-confirm')).toBeVisible();
    await scan(page, `password with error ${locale}`);
  });
}
