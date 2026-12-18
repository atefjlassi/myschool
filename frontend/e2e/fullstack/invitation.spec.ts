import { expect, test } from '@playwright/test';
import {
  completeKeycloakActions,
  createOrganization,
  INVITATION_LINK,
  inviteOwner,
  KEYCLOAK,
  KEYCLOAK_ACTION_LINK,
  keycloakLogin,
  linkIn,
  newPassword,
  uniqueEmail,
  waitForMail,
} from './helpers';

// F-004 AC-2, AC-3, AC-15, AC-16 end to end: console invite → our email (Mailpit) → public page
// → Keycloak "choose your password" email → policy message → password → login → accept → setup.
test('invite an owner, set the password through Keycloak, accept, land in the new organization', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const stamp = Date.now().toString(36);
  const orgName = `École E2E ${stamp}`;
  const email = uniqueEmail('owner.e2e');
  const password = newPassword();

  // 1. Platform admin: create the organization and invite the owner (FR).
  const admin = await browser.newPage();
  await admin.goto('/auth/login');
  await keycloakLogin(admin, 'admin@myschool.local');
  await expect(admin).toHaveURL(/\/fr\/platform\/organizations$/);
  await createOrganization(admin, orgName);
  const shownLink = await inviteOwner(admin, email, 'fr');
  await admin.close();

  // 2. Our invitation email (AC-2): same link as shown in the console, fixed sender (AC-16).
  const invitationMail = await waitForMail(email, /.+/);
  expect(invitationMail.From.Address).toBe('no-reply@myschool.local');
  expect(invitationMail.From.Name).toBe('MySchool');
  expect(linkIn(invitationMail.Text, INVITATION_LINK)).toBe(shownLink);

  // 3. Invitee (no session): public preview → "create my account".
  const invitee = await browser.newPage();
  const response = await invitee.goto(shownLink);
  expect(response?.headers()['referrer-policy']).toBe('strict-origin');
  await expect(invitee.getByTestId('invitation-organization')).toContainText(orgName);
  await invitee.getByTestId('request-account').click();
  await expect(invitee.getByTestId('account-requested')).toBeVisible();

  // 4. Keycloak's "choose your password" email (in the invitation language), then the actions.
  const actionMail = await waitForMail(email, /.+/, { exclude: [invitationMail.ID] });
  expect(actionMail.From.Name).toBe('MySchool');
  const policy = await completeKeycloakActions(
    invitee,
    linkIn(actionMail.Text, KEYCLOAK_ACTION_LINK),
    password,
  );
  console.log(`Keycloak FR policy message: ${policy}`);
  expect(policy).toMatch(/10/);

  // 5. Back on the accept page without SSO session → normal login → accept → setup.
  if (KEYCLOAK.test(invitee.url())) await keycloakLogin(invitee, email, password);
  await expect(invitee).toHaveURL(/\/fr\/invitations\/[A-Za-z0-9_-]{43}\/accept$/);
  await invitee.getByTestId('accept-invitation').click();
  // F-101: /setup resumes at the first wizard step of the new organization.
  await expect(invitee).toHaveURL(/\/fr\/setup\/organization$/);
  await expect(invitee.getByTestId('header-organization')).toHaveText(orgName);
  await expect(invitee.getByTestId('setup-organization')).toContainText(orgName);

  // The link is now used (AC-5).
  await invitee.goto(shownLink);
  await expect(invitee.getByTestId('invitation-preview')).toHaveAttribute('data-state', 'ACCEPTED');
  await invitee.close();
});

test('dev seed invitation (El Amal) preview is valid or already used (AC-5)', async ({ page }) => {
  await page.goto('/ar/invitations/dev-only-invitation-token-el-amal-owner-b00');
  const state = await page.getByTestId('invitation-preview').getAttribute('data-state');
  expect(['VALID', 'ACCEPTED']).toContain(state);
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
});

// F-006 AC-8 (ADR-0013) on the real stack: Keycloak lookup → app_user → account binding check.
test('console: inviting teacher.a@ (TEACHER of Les Oliviers) as owner of El Amal is refused', async ({
  page,
}) => {
  await page.goto('/auth/login');
  await keycloakLogin(page, 'admin@myschool.local');
  await expect(page).toHaveURL(/\/fr\/platform\/organizations$/);
  await page.goto('/fr/platform/organizations?q=amal');
  await page.getByTestId('organization-row-el-amal').getByRole('link').click();
  await expect(page.getByTestId('organization-title')).toHaveText('École El Amal');
  const before = await page.getByTestId('invitation-email').allTextContents();

  await page.getByLabel('Email du promoteur').fill('teacher.a@myschool.local');
  await page.getByTestId('invite-submit').click();
  await expect(page.getByTestId('email-error')).toHaveText(
    "Cette adresse appartient déjà à un compte d'une autre organisation. Utilisez une autre adresse.",
  );
  await expect(page.getByTestId('invitation-link-dialog')).toHaveCount(0);
  await page.reload();
  expect(await page.getByTestId('invitation-email').allTextContents()).toEqual(before);
});
