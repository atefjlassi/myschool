import { expect, type Page, test } from '@playwright/test';
import {
  login,
  openUserMenu,
  ORG_A,
  ORG_B,
  ORG_C,
  seedInvitation,
  signInOnStub,
  stub,
} from './helpers';

// F-004 platform console against the stub (AC-1, AC-2, AC-6, AC-7, AC-10, AC-12, AC-21).
test.beforeEach(async () => {
  await stub('/__stub/reset', {});
});

async function adminLogin(page: Page) {
  // No returnTo: the callback lands a platform admin without organization on the console.
  await page.goto('/auth/login');
  await signInOnStub(page, 'admin@myschool.local');
  await expect(page).toHaveURL('/fr/platform/organizations');
  await expect(page.getByTestId('platform-title')).toHaveText('Console plateforme');
}

test('admin: list, filter and search organizations (AC-10)', async ({ page }) => {
  await adminLogin(page);
  await expect(page.getByTestId('organization-row-les-oliviers')).toBeVisible();
  await expect(page.getByTestId('organization-row-ecole-ennour')).toContainText('Essai');

  await page.getByTestId('filter-status-TRIAL').check();
  await page.getByTestId('filters-apply').click();
  await expect(page).toHaveURL(/status=TRIAL/);
  await expect(page.getByTestId('organization-row-les-oliviers')).toHaveCount(0);
  await expect(page.getByTestId('organization-row-ecole-ennour')).toBeVisible();

  await page.goto('/fr/platform/organizations?q=amal');
  await expect(page.getByTestId('organization-row-el-amal')).toBeVisible();
  await expect(page.getByTestId('organization-count')).toHaveText('1 organisation');

  // The console is French only: /ar is redirected.
  await page.goto('/ar/platform/organizations');
  await expect(page).toHaveURL('/fr/platform/organizations');
});

test('admin: create → invite → copy link → resend → revoke → status lifecycle → audit', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await adminLogin(page);

  // AC-1: create, with a field error first.
  await page.getByTestId('organization-new').click();
  await page.getByLabel('Raison sociale (français)').fill('École Les Jasmins');
  await page.getByLabel('Raison sociale (arabe)').fill('مدرسة الياسمين');
  await page.getByLabel('Téléphone').fill('12');
  await page.getByLabel("Nombre maximal d'élèves").fill('250');
  await page.getByTestId('organization-submit').click();
  await expect(page.getByTestId('phone-error')).toHaveText('Format invalide.');
  await expect(page.getByLabel('Raison sociale (français)')).toHaveValue('École Les Jasmins');
  await page.getByLabel('Téléphone').fill('71 123 456');
  await page.getByTestId('organization-submit').click();

  await expect(page.getByTestId('organization-title')).toHaveText('École Les Jasmins');
  const details = page.getByTestId('organization-details');
  await expect(details).toContainText('Essai');
  await expect(details).toContainText('ecole-les-jasmins');
  await expect(details).toContainText('+21671123456');

  // Edit (merge PATCH): change the plan only.
  await page.getByTestId('organization-edit').click();
  await page.getByLabel("Nombre maximal d'élèves").fill('300');
  await page.getByTestId('organization-submit').click();
  await expect(details).toContainText('0 / 300');

  // AC-2: invite → one-time link + email delivery status, copy.
  await page.getByLabel('Email du promoteur').fill('Owner@Jasmins.tn');
  await page.locator('#field-language').selectOption('ar');
  await page.getByTestId('invite-submit').click();
  const dialog = page.getByTestId('invitation-link-dialog');
  await expect(dialog).toBeVisible();
  const firstLink = await page.getByTestId('invitation-link').inputValue();
  expect(firstLink).toMatch(/^http:\/\/localhost:3100\/ar\/invitations\/[A-Za-z0-9_-]{43}$/);
  await expect(page.getByTestId('invitation-email-delivery')).toHaveAttribute(
    'data-delivery',
    'SENT',
  );
  await page.getByTestId('invitation-link-copy').click();
  await expect(page.getByTestId('invitation-link-copy')).toHaveText('Copié');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(firstLink);
  await page.getByTestId('invitation-link-close').click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('invitation-email')).toHaveText('owner@jasmins.tn');
  await expect(page.getByTestId('invitation-status')).toHaveText('En attente');

  // Same email again → alreadyPending.
  await page.getByLabel('Email du promoteur').fill('owner@jasmins.tn');
  await page.getByTestId('invite-submit').click();
  await expect(page.getByTestId('invite-error')).toContainText('déjà en attente');

  // AC-6: resend → new link, the old one is dead.
  await page.getByTestId('invitation-resend').click();
  await expect(dialog).toBeVisible();
  const secondLink = await page.getByTestId('invitation-link').inputValue();
  expect(secondLink).not.toBe(firstLink);
  await page.getByTestId('invitation-link-close').click();
  const oldPage = await context.newPage();
  await oldPage.goto(firstLink.replace('http://localhost:3100', ''));
  await expect(oldPage.getByTestId('invitation-preview')).toHaveAttribute(
    'data-state',
    'NOT_FOUND',
  );
  await oldPage.close();

  // AC-6: revoke (with confirmation).
  await page.getByTestId('invitation-revoke').click();
  await page.getByTestId('revoke-confirm-button').click();
  await expect(page.getByTestId('invitation-status')).toHaveText('Révoquée');
  await expect(page.getByTestId('invitation-resend')).toHaveCount(0);

  // AC-7: TRIAL → ACTIVE → SUSPENDED → ARCHIVED → SUSPENDED (buttons from allowedTransitions).
  await expect(page.getByTestId('status-action-ARCHIVED')).toHaveCount(0);
  await page.getByTestId('status-action-ACTIVE').click();
  await page.getByTestId('status-confirm-button').click();
  await expect(details).toContainText('Active');
  await page.getByTestId('status-action-SUSPENDED').click();
  await page.getByTestId('status-confirm-button').click();
  await expect(details).toContainText('Suspendue');
  await expect(page.getByTestId('invite-submit')).toBeDisabled();
  await page.getByTestId('status-action-ARCHIVED').click();
  await expect(page.getByTestId('status-confirm-button')).toBeDisabled();
  await page.getByTestId('confirm-slug').fill('ecole-les-jasmins');
  await page.getByTestId('status-confirm-button').click();
  await expect(details).toContainText('Archivée');
  await expect(page.getByTestId('organization-edit')).toHaveCount(0);
  // IMP-001: it can come back, suspended first.
  await page.getByTestId('status-action-SUSPENDED').click();
  await expect(page.getByTestId('status-confirm')).toContainText("Réactiver l'organisation ?");
  await page.getByTestId('status-confirm-button').click();
  await expect(details).toContainText('Suspendue');
  await expect(page.getByTestId('organization-edit')).toBeVisible();

  // AC-21: audit page filtered by this organization and by action.
  const organizationUrl = page.url();
  const organizationId = organizationUrl.split('/').pop()!;
  await page.getByTestId('platform-nav-audit').click();
  await expect(page.getByTestId('audit-table')).toBeVisible();
  await page.getByTestId('audit-filter-organization').selectOption(organizationId);
  await page.getByTestId('audit-filter-action').selectOption('organization.statusChanged');
  await page.getByTestId('audit-filters-apply').click();
  await expect(page).toHaveURL(new RegExp(`organizationId=${organizationId}`));
  const rows = page.getByTestId('audit-row');
  await expect(rows).toHaveCount(4);
  await expect(rows.first()).toContainText('ARCHIVED->SUSPENDED');
  await expect(rows.first()).toContainText('Réussi');

  await page.getByTestId('audit-filter-action').selectOption('invitation.sent');
  await page.getByTestId('audit-filters-apply').click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Invitation envoyée');
  // No personal data on the page (ids only): the invitee email never appears.
  await expect(page.getByTestId('audit-table')).not.toContainText('jasmins.tn');

  // Every console call carried an X-Request-Id.
  const { requestIds } = (await stub('/__stub/platform')) as { requestIds: Array<string | null> };
  expect(requestIds.length).toBeGreaterThan(5);
  for (const id of requestIds) expect(id).toMatch(/^[A-Za-z0-9-]{8,64}$/);
});

test('stale version → resource.conflict and the page reloads (AC-7)', async ({ page, browser }) => {
  await adminLogin(page);
  await page.getByTestId('organization-row-ecole-ennour').getByRole('link').click();
  await expect(page.getByTestId('status-action-ACTIVE')).toBeVisible();

  // Another admin tab changes the status meanwhile.
  const other = await browser.newPage();
  await other.goto('/auth/login');
  await signInOnStub(other, 'admin@myschool.local');
  await other.goto(page.url());
  await other.getByTestId('status-action-SUSPENDED').click();
  await other.getByTestId('status-confirm-button').click();
  await expect(other.getByTestId('organization-details')).toContainText('Suspendue');
  await other.close();

  await page.getByTestId('status-action-ACTIVE').click();
  await page.getByTestId('status-confirm-button').click();
  await expect(page.getByTestId('status-error')).toContainText('modifiées entre-temps');
  await expect(page.getByTestId('organization-details')).toContainText('Suspendue');
});

test('AC-12: an owner cannot open the console; no console entry in the user menu', async ({
  page,
}) => {
  await login(page, 'owner.a@myschool.local');
  await openUserMenu(page);
  await expect(page.getByTestId('logout')).toBeVisible();
  await expect(page.getByTestId('platform-console-link')).toHaveCount(0);
  await page.keyboard.press('Escape');

  await page.goto('/fr/platform/organizations');
  await expect(page).toHaveURL('/fr/forbidden');
  await expect(page.getByTestId('forbidden-page')).toBeVisible();
});

test('platform admin: console entry in the user menu of the app shell', async ({ page }) => {
  await login(page, 'admin@myschool.local', '/fr');
  await expect(page.getByTestId('home-platform-console')).toBeVisible();
  await openUserMenu(page);
  await page.getByTestId('platform-console-link').click();
  await expect(page).toHaveURL('/fr/platform/organizations');
});

test('F-006 AC-8: inviting an account of another organization is refused under the email field', async ({
  page,
}) => {
  await adminLogin(page);
  await page.goto(`/fr/platform/organizations/${ORG_B}`);
  const before = await page.getByTestId('invitation-email').count();

  // teacher.a is TEACHER @ A: it cannot become OWNER of El Amal (ADR-0013).
  await page.getByLabel('Email du promoteur').fill('Teacher.A@myschool.local');
  await page.getByTestId('invite-submit').click();
  await expect(page.getByTestId('email-error')).toHaveText(
    "Cette adresse appartient déjà à un compte d'une autre organisation. Utilisez une autre adresse.",
  );
  await expect(page.getByLabel('Email du promoteur')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByLabel('Email du promoteur')).toHaveValue('Teacher.A@myschool.local');
  await expect(page.getByTestId('invite-error')).toHaveCount(0);
  await expect(page.getByTestId('invitation-link-dialog')).toHaveCount(0);
  // Nothing stored.
  await expect(page.getByTestId('invitation-email')).toHaveCount(before);

  // A parent of A and B is a family account: still refused for a staff role (OWNER).
  await page.getByLabel('Email du promoteur').fill('parent@myschool.local');
  await page.getByTestId('invite-submit').click();
  await expect(page.getByTestId('email-error')).toContainText('autre organisation');

  // 503 identity.providerUnavailable (Keycloak down, fail closed): message on top.
  await stub('/__stub/fail', {
    method: 'POST',
    path: `/api/v1/platform/organizations/${ORG_B}/invitations`,
    status: 503,
    code: 'identity.providerUnavailable',
  });
  await page.getByLabel('Email du promoteur').fill('owner.new@t.tn');
  await page.getByTestId('invite-submit').click();
  await expect(page.getByTestId('invite-error')).toHaveText(
    "Le service d'identité est indisponible. Réessayez dans quelques instants.",
  );
  await expect(page.getByTestId('email-error')).toHaveCount(0);
});

test('F-004 AC-22: a member is not invited again; the form stays on one line with its error', async ({
  page,
}) => {
  await adminLogin(page);
  await page.goto(`/fr/platform/organizations/${ORG_A}`);
  const before = await page.getByTestId('invitation-email').count();
  const email = page.getByLabel('Email du promoteur');
  const bottoms = () =>
    Promise.all(
      [email, page.locator('#field-language'), page.getByTestId('invite-submit')].map(
        async (field) => {
          const box = (await field.boundingBox())!;
          return Math.round(box.y + box.height);
        },
      ),
    );
  const oneLine = async () => {
    const [first, ...others] = await bottoms();
    for (const other of others) expect(Math.abs(other - first)).toBeLessThanOrEqual(1);
  };
  await oneLine();

  await email.fill('owner.a@myschool.local');
  await page.getByTestId('invite-submit').click();
  await expect(page.getByTestId('email-error')).toHaveText(
    "Cette adresse appartient déjà à un membre de cette organisation. Aucune invitation n'a été envoyée.",
  );
  await oneLine();
  await expect(page.getByTestId('invitation-link-dialog')).toHaveCount(0);
  await expect(page.getByTestId('invitation-email')).toHaveCount(before);

  // On a phone the fields stay one under the other.
  await page.setViewportSize({ width: 375, height: 740 });
  const [first, second, third] = await bottoms();
  expect(second).toBeGreaterThan(first);
  expect(third).toBeGreaterThan(second);
});

test('F-006 AC-8: resending to an account of another organization is refused, link unchanged', async ({
  page,
}) => {
  // A pending invitation created before teacher.a was bound (seeded directly in the stub).
  await seedInvitation({ organizationId: ORG_C, email: 'teacher.a@myschool.local' });
  await adminLogin(page);
  await page.goto(`/fr/platform/organizations/${ORG_C}`);
  await expect(page.getByTestId('invitation-email')).toHaveText('teacher.a@myschool.local');
  const meta = await page.getByTestId('invitation-list').textContent();

  await page.getByTestId('invitation-resend').click();
  await expect(page.getByTestId('invitation-error')).toHaveText(
    "Cette adresse appartient déjà à un compte d'une autre organisation. Utilisez une autre adresse.",
  );
  await expect(page.getByTestId('invitation-link-dialog')).toHaveCount(0);
  // No rotation: same send count and dates.
  await expect(page.getByTestId('invitation-list')).toHaveText(meta ?? '');

  const { audit } = (await stub('/__stub/platform')) as {
    audit: Array<{ action: string; outcome: string; errorCode: string | null }>;
  };
  expect(audit).toContainEqual(
    expect.objectContaining({
      action: 'invitation.resent',
      outcome: 'denied',
      errorCode: 'invitation.accountInOtherOrganization',
    }),
  );
});
