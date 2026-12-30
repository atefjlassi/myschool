import { type Browser, expect, type Page } from '@playwright/test';
import { choose } from '../helpers';

// Shared helpers of the full-stack specs (local only: Keycloak + Mailpit + backend + Next).
// Every origin comes from the environment, so agents run on Next :3001 / backend :8081 without
// ever reaching the user's :3000 (root CLAUDE.md "Local environment for agents"):
//   FULLSTACK_APP_URL       Next (default http://localhost:3000, the user's own runs)
//   FULLSTACK_KEYCLOAK_URL  Keycloak origin (default http://localhost:8180)
//   FULLSTACK_MAILPIT_URL   Mailpit UI/API (default http://localhost:8025)
//
// Theme links back to the app ("Retour à MySchool", "Se reconnecter", "Recommencer la connexion" on error,
// logout and info pages without a client) use Keycloak's MYSCHOOL_APP_URL (theme property msAppUrl,
// default http://localhost:3000): on a stack started for :3001 they may still point at the user's :3000.
// Specs assert those links (visibility, text), they never follow them.
// Dev users and password from the README (local development only).
export const DEV_PASSWORD = process.env.FULLSTACK_PASSWORD ?? 'Dev-only-2026!';
export const APP_URL = new URL(process.env.FULLSTACK_APP_URL ?? 'http://localhost:3000').origin;
export const KEYCLOAK_URL = new URL(process.env.FULLSTACK_KEYCLOAK_URL ?? 'http://localhost:8180')
  .origin;
export const REALM_URL = `${KEYCLOAK_URL}/realms/myschool`;
const MAILPIT = process.env.FULLSTACK_MAILPIT_URL ?? 'http://localhost:8025';

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Any page of the realm on the configured Keycloak (anchored on the origin). */
export const KEYCLOAK = new RegExp(`^${escapeRegExp(REALM_URL)}/`);

/** Host predicate: the URL is on the app under test (never a glob, which matches any host). */
export function onApp(url: URL | string): boolean {
  return new URL(url).origin === APP_URL;
}

/** Host predicate: the URL is on the configured Keycloak. */
export function onKeycloak(url: URL | string): boolean {
  return new URL(url).origin === KEYCLOAK_URL;
}

/** Predicate for `toHaveURL`/`waitForURL`: on the app, with exactly this path (and query). */
export function appPath(pathAndQuery: string | RegExp): (url: URL) => boolean {
  return (url) =>
    onApp(url) &&
    (typeof pathAndQuery === 'string'
      ? url.pathname + url.search === pathAndQuery
      : pathAndQuery.test(url.pathname + url.search));
}

/** A fresh, policy-compliant password (AC-15: 10..128, not the username/email). */
export function newPassword(): string {
  return `E2e-pass-${Date.now().toString(36)}!`;
}

/** Unique address per run so specs can be re-run against the same database. */
export function uniqueEmail(prefix: string): string {
  return `${prefix}.${Date.now().toString(36)}@myschool.local`;
}

type MailSummary = {
  ID: string;
  Subject: string;
  From: { Address: string; Name: string };
  To: Array<{ Address: string }>;
};

/** Waits for a mail to `to` whose subject matches, returns it with its text body. */
export async function waitForMail(
  to: string,
  subject: RegExp,
  options: { timeoutMs?: number; exclude?: string[] } = {},
): Promise<MailSummary & { Text: string; HTML: string }> {
  const deadline = Date.now() + (options.timeoutMs ?? 30_000);
  while (Date.now() < deadline) {
    const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`);
    const { messages } = (await res.json()) as { messages: MailSummary[] };
    const mail = messages.find(
      (m) => subject.test(m.Subject) && !(options.exclude ?? []).includes(m.ID),
    );
    if (mail) {
      const full = (await (await fetch(`${MAILPIT}/api/v1/message/${mail.ID}`)).json()) as {
        Text: string;
        HTML: string;
      };
      return { ...mail, Text: full.Text, HTML: full.HTML };
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`No mail to ${to} matching ${subject} within the timeout`);
}

export async function mailsTo(to: string): Promise<MailSummary[]> {
  const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`);
  return ((await res.json()) as { messages: MailSummary[] }).messages;
}

/** First link of a mail body matching `pattern` (HTML entities decoded). */
export function linkIn(body: string, pattern: RegExp): string {
  const match = body.replace(/&amp;/g, '&').match(pattern);
  if (!match) throw new Error(`No link matching ${pattern} in the mail`);
  return match[0];
}

export const INVITATION_LINK = new RegExp(
  `${escapeRegExp(APP_URL)}/(?:fr|ar)/invitations/[A-Za-z0-9_-]{43}`,
);
export const KEYCLOAK_ACTION_LINK = new RegExp(
  `${escapeRegExp(REALM_URL)}/login-actions/action-token\\?[^\\s"<>\\]]+`,
);

/** Fills the real Keycloak login form (page already on Keycloak). */
export async function keycloakLogin(page: Page, username: string, password = DEV_PASSWORD) {
  await expect(page).toHaveURL(KEYCLOAK);
  await page.locator('#username').fill(username);
  await page.locator('#password').fill(password);
  await page.locator('#kc-login').click();
}

/** Admin creates an organization in the console and returns its detail URL and name. */
export async function createOrganization(page: Page, name: string): Promise<string> {
  await page.goto('/fr/platform/organizations/new');
  await page.getByLabel('Raison sociale (français)').fill(name);
  await page.getByLabel('Téléphone').fill('71 123 456');
  await page.getByLabel("Nombre maximal d'élèves").fill('200');
  await page.getByTestId('organization-submit').click();
  await expect(page.getByTestId('organization-title')).toHaveText(name);
  return page.url();
}

/** Admin invites `email` from the organization page; returns the one-time link shown. */
export async function inviteOwner(page: Page, email: string, language: 'fr' | 'ar') {
  await page.getByLabel('Email du promoteur').fill(email);
  await choose(page.getByLabel("Langue de l'email"), language);
  await page.getByTestId('invite-submit').click();
  await expect(page.getByTestId('invitation-link-dialog')).toBeVisible();
  const link = await page.getByTestId('invitation-link').inputValue();
  await expect(page.getByTestId('invitation-email-delivery')).toHaveAttribute(
    'data-delivery',
    'SENT',
  );
  await page.getByTestId('invitation-link-close').click();
  // The backend must build links on the Next under test (APP_URL=FULLSTACK_APP_URL), never :3000.
  expect(onApp(link), `invitation link ${link} is not on ${APP_URL}`).toBe(true);
  return link;
}

/**
 * Creates an organization as the platform admin, invites `email` as its owner in `language`, and
 * requests the Keycloak account e-mail from the public invitation page. Returns the action link
 * (not opened yet) and the ids of the mails already received.
 */
export async function inviteNewUser(browser: Browser, email: string, language: 'fr' | 'ar') {
  const admin = await browser.newPage();
  await admin.goto('/auth/login');
  await keycloakLogin(admin, 'admin@myschool.local');
  await createOrganization(admin, `École F007 ${language} ${Date.now().toString(36)}`);
  const link = await inviteOwner(admin, email, language);
  await admin.close();

  const page = await browser.newPage();
  const invitationMail = await waitForMail(email, /.+/);
  await page.goto(link);
  await page.getByTestId('request-account').click();
  await expect(page.getByTestId('account-requested')).toBeVisible();
  await page.close();
  const actionMail = await waitForMail(email, /.+/, { exclude: [invitationMail.ID] });
  return {
    invitationLink: link,
    actionLink: linkIn(actionMail.Text, KEYCLOAK_ACTION_LINK),
    actionMail,
    known: [invitationMail.ID, actionMail.ID],
  };
}

/**
 * Follows Keycloak's "choose your password" action link: profile (new user), then password
 * (first a too-short one to see the policy message, AC-15), until Keycloak sends the browser back
 * to the app. Returns the policy message shown.
 */
export async function completeKeycloakActions(
  page: Page,
  actionLink: string,
  password: string,
): Promise<string | null> {
  await page.goto(actionLink);
  let policyMessage: string | null = null;
  for (let step = 0; step < 8; step++) {
    await page.waitForLoadState('domcontentloaded');
    if (onApp(page.url())) return policyMessage;
    if (await page.locator('#password-new').isVisible()) {
      if (policyMessage === null) {
        await page.locator('#password-new').fill('Short-1!');
        await page.locator('#password-confirm').fill('Short-1!');
        await page.locator('[type=submit]').first().click();
        const error = page.locator('[id^="input-error"], .alert-error, .pf-m-danger').first();
        await expect(error).toBeVisible();
        policyMessage = (await error.innerText()).trim();
        continue;
      }
      await page.locator('#password-new').fill(password);
      await page.locator('#password-confirm').fill(password);
      await page.locator('[type=submit]').first().click();
      continue;
    }
    if (await page.locator('#firstName').isVisible()) {
      await page.locator('#firstName').fill('Promoteur');
      await page.locator('#lastName').fill('E2E');
      await page.locator('[type=submit]').first().click();
      continue;
    }
    // Info page ("Your account has been updated") with a link back to the application.
    const back = page.locator(`a[href^="${APP_URL}"]`).first();
    if (await back.isVisible()) {
      await back.click();
      continue;
    }
    // The app sent the browser back to the Keycloak login (no SSO session after the actions):
    // done, the caller signs in.
    if (await page.locator('#kc-form-login').isVisible()) return policyMessage;
    // "Click here to proceed" / F-007 "Commencer" on the activation intro. The language switch
    // links (hreflang) and "Mot de passe oublié ?" also point at login-actions: never "proceed".
    const proceed = page
      .locator(
        'a[href*="action-token"]:not([hreflang]), ' +
          'a[href*="login-actions"]:not([hreflang]):not([href*="reset-credentials"])',
      )
      .first();
    if (await proceed.isVisible()) {
      await proceed.click();
      continue;
    }
    await page.waitForTimeout(500);
  }
  throw new Error(`Keycloak actions did not return to the app (at ${page.url()})`);
}
