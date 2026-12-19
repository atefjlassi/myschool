import { type Browser, expect, type Page, test } from '@playwright/test';
import {
  APP_URL,
  appPath,
  DEV_PASSWORD,
  inviteNewUser,
  KEYCLOAK,
  KEYCLOAK_ACTION_LINK,
  KEYCLOAK_URL,
  keycloakLogin,
  linkIn,
  mailsTo,
  newPassword,
  onApp,
  REALM_URL,
  uniqueEmail,
  waitForMail,
} from './helpers';

// F-007 login pages on the real Keycloak with the `myschool` theme (spec §6.2 `login-pages`).
// One fresh invitee per run walks activation → password rules → account ready → login; the same
// account then serves the lockout (AC-10) and password-reset (AC-22…26) checks. Dev users only get
// read-only checks or a single failed attempt (quick-login lock needs two within 1 s, §8 R4).
test.describe.configure({ mode: 'serial' });

const ERR_INVALID = 'Adresse e-mail ou mot de passe incorrect.';
const LOCK_HINT = /bloquée quelques minutes/;

let invitee: { email: string; password: string; actionLink: string } | null = null;

/** Visible text of `<main>` with whitespace collapsed (input values are not part of it). */
async function mainText(page: Page): Promise<string> {
  return (await page.locator('main').innerText()).replace(/\s+/g, ' ').trim();
}

/** Submits a Keycloak form without the browser's `required` check (server-side errors). */
async function submitWithoutValidation(page: Page, formSelector: string) {
  await page.locator(formSelector).evaluate((form: HTMLFormElement) => {
    form.noValidate = true;
  });
  await page.locator(`${formSelector} [type=submit]`).first().click();
  await page.waitForLoadState('domcontentloaded');
}

async function openLogin(page: Page, locale: 'fr' | 'ar' = 'fr') {
  await page.goto(`/${locale}`);
  await expect(page).toHaveURL(KEYCLOAK);
  await expect(page.locator('#kc-form-login')).toBeVisible();
}

async function failLogin(page: Page, username: string, password: string) {
  await page.locator('#username').fill(username);
  await page.locator('#password').fill(password);
  await page.locator('#kc-login').click();
  await expect(page.locator('#ms-alert')).toBeVisible();
}

async function freshPage(browser: Browser, options: { javaScriptEnabled?: boolean } = {}) {
  const context = await browser.newContext({ baseURL: APP_URL, ...options });
  return context.newPage();
}

test('AC-7, AC-5: login page copy, attributes, focus, and no request to another host', async ({
  page,
}) => {
  const foreign: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.origin !== KEYCLOAK_URL && url.origin !== APP_URL) foreign.push(request.url());
  });
  const keycloakAssets: string[] = [];
  page.on('requestfinished', (request) => {
    if (request.resourceType() !== 'document' && KEYCLOAK.test(page.url())) {
      keycloakAssets.push(request.url());
    }
  });

  await openLogin(page);
  await page.waitForLoadState('networkidle');

  await expect(page).toHaveTitle('Connexion · MySchool');
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(page.locator('main h1')).toHaveCount(1);
  await expect(page.locator('main h1')).toHaveText('Connexion');
  const username = page.locator('#username');
  await expect(username).toHaveAttribute('type', 'text');
  await expect(username).toHaveAttribute('inputmode', 'email');
  await expect(username).toHaveAttribute('autocomplete', 'username');
  await expect(username).toHaveAttribute('autocapitalize', 'none');
  await expect(username).toHaveAttribute('spellcheck', 'false');
  await expect(username).toHaveAttribute('required', '');
  await expect(username).toBeFocused();
  await expect(page.locator('label[for="username"]')).toHaveText('Adresse e-mail');
  await expect(page.locator('#password')).toHaveAttribute('autocomplete', 'current-password');
  await expect(page.locator('#password')).toHaveValue('');
  await expect(page.locator('#kc-login')).toHaveText('Se connecter');
  await expect(page.getByRole('link', { name: 'Mot de passe oublié ?' })).toBeVisible();
  await expect(page.getByText('Les comptes MySchool sont créés sur invitation.')).toBeVisible();
  await expect(page.locator('[name="rememberMe"]')).toHaveCount(0);
  await expect(page.locator('a[href*="registration"]')).toHaveCount(0);
  await expect(page.locator('a[hreflang="fr"]')).toHaveAttribute('aria-current', 'true');

  // AC-5: fonts, CSS and JS are served by Keycloak itself; nothing else is contacted.
  expect(foreign, 'requests to a third-party host').toEqual([]);
  expect(keycloakAssets.length).toBeGreaterThan(0);
  for (const url of keycloakAssets) expect(new URL(url).origin).toBe(KEYCLOAK_URL);
});

test('AC-9: wrong password and unknown e-mail give the same neutral alert (focus, e-mail kept, password cleared)', async ({
  browser,
}) => {
  const wrong = await freshPage(browser);
  await openLogin(wrong);
  await failLogin(wrong, 'teacher.b@myschool.local', 'Not-the-password-1!');
  await expect(wrong.locator('#ms-alert')).toContainText(ERR_INVALID);
  await expect(wrong.locator('#ms-alert')).toContainText(LOCK_HINT);
  await expect(wrong.locator('#ms-alert')).toBeFocused();
  await expect(wrong.locator('#username')).toHaveValue('teacher.b@myschool.local');
  await expect(wrong.locator('#password')).toHaveValue('');
  await expect(wrong.locator('#username')).toHaveAttribute('aria-invalid', 'true');
  await expect(wrong.locator('#password')).toHaveAttribute('aria-invalid', 'true');

  const unknown = await freshPage(browser);
  await openLogin(unknown);
  await failLogin(unknown, uniqueEmail('nobody'), 'Not-the-password-1!');
  expect(await mainText(unknown)).toBe(await mainText(wrong));
  await expect(unknown.locator('#username')).toHaveAttribute('aria-invalid', 'true');
  await expect(unknown.locator('#password')).toHaveAttribute('aria-invalid', 'true');
  await wrong.context().close();
  await unknown.context().close();
});

test('AC-8: a double click on "Se connecter" sends one request', async ({ page }) => {
  await openLogin(page);
  let posts = 0;
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().includes('/login-actions/authenticate')) {
      posts++;
    }
  });
  await page.locator('#username').fill('teacher.b@myschool.local');
  await page.locator('#password').fill(DEV_PASSWORD);
  await page.locator('#kc-login').dblclick();
  await expect(page.getByTestId('header-organization')).toBeVisible({ timeout: 20_000 });
  expect(posts).toBe(1);
});

test('AC-15…17: forgot password — prefilled, empty error, neutral answer for known and unknown', async ({
  browser,
}) => {
  const page = await freshPage(browser);
  await openLogin(page);
  // AC-15: what was typed on a failed login is kept (CP0 item 6b).
  await failLogin(page, 'secretary.b@myschool.local', 'Not-the-password-2!');
  await page.getByRole('link', { name: 'Mot de passe oublié ?' }).click();
  await expect(page).toHaveTitle('Mot de passe oublié · MySchool');
  await expect(page.locator('#kc-reset-password-form')).toBeVisible();
  await expect(page.locator('#username')).toHaveValue('secretary.b@myschool.local');
  await expect(page.getByRole('link', { name: 'Retour à la connexion' })).toBeVisible();

  // AC-16: empty e-mail → summary + field error.
  await page.locator('#username').fill('');
  await submitWithoutValidation(page, '#kc-reset-password-form');
  await expect(page.locator('#ms-error-summary')).toBeFocused();
  await expect(page.locator('#ms-error-summary a[href="#username"]')).toBeVisible();
  await expect(page.locator('#input-error-username')).toHaveText('Saisissez votre adresse e-mail.');
  await expect(page.locator('#username')).toHaveAttribute('aria-invalid', 'true');

  // AC-17: known address → login page with the neutral success alert; a mail is sent.
  const before = (await mailsTo('secretary.b@myschool.local')).map((m) => m.ID);
  await page.locator('#username').fill('secretary.b@myschool.local');
  await page.locator('#kc-reset-password-form [type=submit]').click();
  await expect(page.locator('#kc-form-login')).toBeVisible();
  await expect(page.locator('#ms-alert')).toContainText('Vérifiez votre boîte e-mail');
  const known = await mainText(page);
  await waitForMail('secretary.b@myschool.local', /.+/, { exclude: before });

  // Unknown address → byte-identical visible page, and no mail.
  const other = await freshPage(browser);
  await openLogin(other);
  await other.getByRole('link', { name: 'Mot de passe oublié ?' }).click();
  const nobody = uniqueEmail('nobody');
  await other.locator('#username').fill(nobody);
  await other.locator('#kc-reset-password-form [type=submit]').click();
  await expect(other.locator('#kc-form-login')).toBeVisible();
  expect(await mainText(other)).toBe(known);
  await other.waitForTimeout(3_000);
  expect(await mailsTo(nobody)).toEqual([]);
  await page.context().close();
  await other.context().close();
});

test('AC-18…24, AC-27: activation — intro → your information → password rules → account ready', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const email = uniqueEmail('f007.activation');
  const password = newPassword();
  const { actionLink } = await inviteNewUser(browser, email, 'fr');
  const page = await freshPage(browser);

  // AC-18: intro with the two steps, the personal-link hint and "Commencer".
  await page.goto(actionLink);
  await expect(page).toHaveTitle('Activez votre compte · MySchool');
  await expect(page.locator('main h1')).toHaveText('Activez votre compte');
  await expect(page.locator('main h1')).toBeFocused();
  await expect(page.locator('main ol li')).toHaveText([
    /Vérifier votre nom/,
    /Choisir votre mot de passe/,
  ]);
  await expect(page.getByText('Ce lien est personnel. Ne le partagez pas.')).toBeVisible();
  await page.getByRole('link', { name: 'Commencer' }).click();

  // "Vos informations": read-only e-mail, required names, server-side errors.
  await expect(page.locator('main h1')).toHaveText('Vos informations');
  await expect(page.locator('#email')).toHaveValue(email);
  await expect(page.locator('#email')).toHaveAttribute('readonly', '');
  await expect(page.locator('#firstName')).toHaveAttribute('dir', 'auto');
  await page.locator('#firstName').fill('');
  await page.locator('#lastName').fill('E2E');
  await submitWithoutValidation(page, '#kc-update-profile-form');
  await expect(page.locator('#ms-error-summary')).toBeFocused();
  await expect(page.locator('#input-error-firstName')).toHaveText('Saisissez votre prénom.');
  await expect(page.locator('#firstName')).toHaveAttribute('aria-invalid', 'true');
  await page.locator('#firstName').fill('Promoteur');
  await page.locator('#lastName').fill('E2E');
  await page.locator('#kc-update-profile-form [type=submit]').click();

  // AC-22/23: choose password — rules always visible, checkbox checked, focus on the field.
  await expect(page).toHaveTitle('Choisissez votre mot de passe · MySchool');
  const pw = page.locator('#password-new');
  const confirm = page.locator('#password-confirm');
  await expect(pw).toBeFocused();
  await expect(pw).toHaveAttribute('aria-describedby', /ms-pw-rules/);
  await expect(page.locator('#ms-pw-rules li')).toHaveText([
    /au moins 10 caractères/,
    /différent de votre adresse e-mail/,
    /3 derniers mots de passe/,
  ]);
  await expect(page.locator('#logout-sessions')).toBeChecked();
  await expect(page.locator('input#username[type=text]')).toHaveValue(email);

  // AC-24: one error at a time, both fields come back empty; numbers from the realm policy.
  const cases: Array<{
    label: string;
    value: string;
    confirmValue?: string;
    field: 'password-new' | 'password-confirm';
    text: string | RegExp;
    rule?: string;
  }> = [
    { label: 'empty', value: '', field: 'password-new', text: 'Saisissez un mot de passe.' },
    {
      label: 'mismatch',
      value: 'Abcdefghij-1',
      confirmValue: 'Abcdefghij-2',
      field: 'password-confirm',
      text: 'Les deux mots de passe ne sont pas identiques.',
    },
    {
      label: 'too short',
      value: 'Short-1!',
      field: 'password-new',
      text: 'Le mot de passe doit contenir au moins 10 caractères.',
      rule: 'length',
    },
    {
      label: 'too long',
      value: `A1-${'x'.repeat(126)}`,
      field: 'password-new',
      text: 'Le mot de passe ne doit pas dépasser 128 caractères.',
      rule: 'length',
    },
    {
      label: 'equal to the e-mail',
      value: email,
      field: 'password-new',
      text: 'Le mot de passe ne doit pas être votre adresse e-mail.',
      rule: 'notEmail',
    },
  ];
  for (const c of cases) {
    await test.step(`password error: ${c.label}`, async () => {
      await pw.fill(c.value);
      await confirm.fill(c.confirmValue ?? c.value);
      await submitWithoutValidation(page, '#kc-passwd-update-form');
      await expect(page.locator(`#input-error-${c.field}`)).toHaveText(c.text);
      await expect(page.locator('#ms-error-summary')).toBeFocused();
      await expect(page.locator(`#ms-error-summary a[href="#${c.field}"]`)).toBeVisible();
      await expect(page.locator('[id^="input-error-"]')).toHaveCount(1);
      await expect(pw).toHaveValue('');
      await expect(confirm).toHaveValue('');
      if (c.rule) {
        await expect(page.locator(`#ms-pw-rules li[data-rule="${c.rule}"]`)).toHaveClass(/ms-bad/);
      }
    });
  }

  // AC-27: valid password → "Votre compte est prêt" → "Continuer" → app accept page.
  await pw.fill(password);
  await confirm.fill(password);
  await page.locator('#kc-passwd-update-form [type=submit]').click();
  await expect(page.locator('main h1')).toHaveText('Votre compte est prêt');
  await expect(page.locator('main h1')).toBeFocused();
  const cta = page.getByRole('link', { name: 'Continuer' });
  expect(onApp((await cta.getAttribute('href'))!)).toBe(true);
  await cta.click();
  if (KEYCLOAK.test(page.url())) await keycloakLogin(page, email, password);
  await expect(page).toHaveURL(appPath(/^\/fr\/invitations\/[A-Za-z0-9_-]{43}\/accept$/));

  // AC-30: the used action link → "Lien expiré ou déjà utilisé" error variant.
  const reuse = await freshPage(browser);
  await reuse.goto(actionLink);
  await expect(reuse.locator('main h1')).toHaveText('Lien expiré ou déjà utilisé');
  await expect(reuse.getByRole('link', { name: 'Demander un nouveau lien' })).toBeVisible();
  await reuse.context().close();
  await page.context().close();

  invitee = { email, password, actionLink };
});

test('AC-10: a temporarily locked account looks exactly like a wrong password', async ({
  browser,
}) => {
  test.skip(!invitee, 'needs the account activated by the previous test');
  const { email, password } = invitee!;
  const reference = await freshPage(browser);
  await openLogin(reference);
  await failLogin(reference, uniqueEmail('nobody'), 'Not-the-password-3!');
  const neutral = await mainText(reference);

  // Two failures within 1 s trigger Keycloak's quick-login lock (CP0 item 1). Sequential attempts can be
  // more than 1 s apart on a slow machine, so two independent login forms are submitted together.
  const tabs = await Promise.all([freshPage(browser), freshPage(browser)]);
  await Promise.all(tabs.map((tab) => openLogin(tab)));
  for (const [i, tab] of tabs.entries()) {
    await tab.locator('#username').fill(email);
    await tab.locator('#password').fill(`Not-the-password-${i + 4}!`);
  }
  await Promise.all(tabs.map((tab) => tab.locator('#kc-login').click()));
  await Promise.all(tabs.map((tab) => expect(tab.locator('#ms-alert')).toBeVisible()));
  for (const tab of tabs) await tab.context().close();

  // Locked now: the RIGHT password gets the same neutral page, no "locked" wording, no minutes.
  const page = await freshPage(browser);
  await openLogin(page);
  await failLogin(page, email, password);
  expect(await mainText(page)).toBe(neutral);
  expect(await mainText(page)).not.toMatch(/\d+\s*min/);
  await reference.context().close();
  await page.context().close();
});

test('AC-22, AC-24 history, AC-26: password reset from another browser', async ({ browser }) => {
  test.skip(!invitee, 'needs the account activated by the previous tests');
  test.setTimeout(180_000);
  const { email, password } = invitee!;
  // The quick-login lock of the previous test lasts about a minute; a reset does not need login.
  const known = (await mailsTo(email)).map((m) => m.ID);
  const page = await freshPage(browser);
  await openLogin(page);
  await page.getByRole('link', { name: 'Mot de passe oublié ?' }).click();
  await page.locator('#username').fill(email);
  await page.locator('#kc-reset-password-form [type=submit]').click();
  await expect(page.locator('#ms-alert')).toContainText('Vérifiez votre boîte e-mail');
  const mail = await waitForMail(email, /.+/, { exclude: known });
  await page.context().close();

  // Opened in a browser without the login session (AC-26).
  const other = await freshPage(browser);
  await other.goto(linkIn(mail.Text, KEYCLOAK_ACTION_LINK));
  await expect(other.locator('main h1')).toHaveText('Choisissez votre mot de passe');
  await expect(other.locator('#logout-sessions')).toBeChecked();

  // AC-24: the current password counts as one of the last 3.
  await other.locator('#password-new').fill(password);
  await other.locator('#password-confirm').fill(password);
  await other.locator('#kc-passwd-update-form [type=submit]').click();
  await expect(other.locator('#input-error-password-new')).toHaveText(
    'Vous avez déjà utilisé ce mot de passe récemment. Choisissez-en un autre.',
  );
  await expect(other.locator('#ms-pw-rules li[data-rule="history"]')).toHaveClass(/ms-bad/);

  const next = `${newPassword()}r`;
  await other.locator('#password-new').fill(next);
  await other.locator('#password-confirm').fill(next);
  await other.locator('#kc-passwd-update-form [type=submit]').click();
  // AC-26 (spec S4): "Mot de passe modifié" page, or Keycloak signs in and redirects to the app.
  await expect
    .poll(async () => (onApp(other.url()) ? 'app' : await other.locator('main h1').textContent()))
    .toMatch(/^(app|Mot de passe modifié)$/);
  if (!onApp(other.url())) {
    await expect(other.getByRole('link', { name: 'Se connecter' })).toBeVisible();
  }
  invitee = { ...invitee!, password: next };
  await other.context().close();
});

test('AC-30: an invalid action token shows the link-expired error page', async ({ page }) => {
  await page.goto(`${REALM_URL}/login-actions/action-token?key=not-a-valid-token`);
  await expect(page).toHaveTitle('Lien expiré · MySchool');
  await expect(page.locator('main h1')).toHaveText('Lien expiré ou déjà utilisé');
  await expect(page.locator('main h1')).toBeFocused();
  await expect(page.getByRole('link', { name: 'Demander un nouveau lien' })).toBeVisible();
  // No raw key or exception text leaks (AC-30).
  expect(await mainText(page)).not.toMatch(/[a-z]+[A-Z][a-zA-Z]+Message|Exception|\$\{/);
});

test('AC-31: logout without id_token_hint → confirm page → signed out', async ({ browser }) => {
  const page = await freshPage(browser);
  await openLogin(page);
  await keycloakLogin(page, 'teacher.b@myschool.local');
  await expect(page.getByTestId('header-organization')).toBeVisible();

  const redirect = encodeURIComponent(`${APP_URL}/`);
  await page.goto(
    `${REALM_URL}/protocol/openid-connect/logout?client_id=myschool-web&post_logout_redirect_uri=${redirect}`,
  );
  await expect(page.locator('main h1')).toHaveText('Se déconnecter ?');
  await expect(page.getByRole('link', { name: 'Retour à MySchool' })).toBeVisible();
  await page.locator('#kc-logout').click();
  // Spec S4: Keycloak either redirects to post_logout_redirect_uri (the app, which keeps its own
  // BFF session: this fallback only ends the Keycloak session) or shows "Vous êtes déconnecté".
  await expect
    .poll(async () => (onApp(page.url()) ? 'app' : await page.locator('main h1').textContent()))
    .toMatch(/^(app|Vous êtes déconnecté)$/);
  if (!onApp(page.url())) {
    await expect(page.getByRole('link', { name: 'Se reconnecter' })).toBeVisible();
  }
  // The Keycloak session is gone: a new authorization request shows the login form again.
  await page.goto(
    `${REALM_URL}/protocol/openid-connect/auth?client_id=myschool-web&response_type=code&scope=openid&redirect_uri=${encodeURIComponent(`${APP_URL}/auth/callback`)}`,
  );
  await expect(page.locator('#kc-form-login')).toBeVisible();
  await page.context().close();
});

test('AC-40: without JavaScript, sign in and the reset request still work', async ({ browser }) => {
  const page = await freshPage(browser, { javaScriptEnabled: false });
  await page.goto('/fr');
  await expect(page).toHaveURL(KEYCLOAK);
  // The show/hide button is only revealed by JS.
  await expect(page.locator('[data-ms-toggle]').first()).toBeHidden();
  await page.getByRole('link', { name: 'Mot de passe oublié ?' }).click();
  await page.locator('#username').fill(uniqueEmail('nobody'));
  await page.locator('#kc-reset-password-form [type=submit]').click();
  await expect(page.locator('#ms-alert')).toContainText('Vérifiez votre boîte e-mail');

  await page.goto('/fr');
  await keycloakLogin(page, 'teacher.b@myschool.local');
  await expect(page).toHaveURL(appPath('/fr'));
  await page.context().close();
});
