import { expect, type Page } from '@playwright/test';

// Shared helpers of the F-004 full-stack specs (local only: compose + backend + Next on :3000).
// Dev users and password from the README (local development only).
export const DEV_PASSWORD = process.env.FULLSTACK_PASSWORD ?? 'Dev-only-2026!';
export const KEYCLOAK = /localhost:8180\/realms\/myschool\//;
const MAILPIT = process.env.FULLSTACK_MAILPIT_URL ?? 'http://localhost:8025';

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

export const INVITATION_LINK = /http:\/\/localhost:3000\/(?:fr|ar)\/invitations\/[A-Za-z0-9_-]{43}/;
export const KEYCLOAK_ACTION_LINK =
  /http:\/\/localhost:8180\/realms\/myschool\/login-actions\/action-token\?[^\s"<>\]]+/;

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
  await page.getByLabel("Langue de l'email").selectOption(language);
  await page.getByTestId('invite-submit').click();
  await expect(page.getByTestId('invitation-link-dialog')).toBeVisible();
  const link = await page.getByTestId('invitation-link').inputValue();
  await expect(page.getByTestId('invitation-email-delivery')).toHaveAttribute(
    'data-delivery',
    'SENT',
  );
  await page.getByTestId('invitation-link-close').click();
  return link;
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
    if (page.url().startsWith('http://localhost:3000')) return policyMessage;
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
    const back = page.locator('a[href*="localhost:3000"]').first();
    if (await back.isVisible()) {
      await back.click();
      continue;
    }
    // "Click here to proceed" confirmation of the action token.
    const proceed = page.locator('a[href*="action-token"], a[href*="login-actions"]').first();
    if (await proceed.isVisible()) {
      await proceed.click();
      continue;
    }
    await page.waitForTimeout(500);
  }
  throw new Error(`Keycloak actions did not return to the app (at ${page.url()})`);
}
