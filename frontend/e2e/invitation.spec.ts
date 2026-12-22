import { expect, test } from '@playwright/test';
import { DEV_INVITATION_TOKEN, ORG_C, seedInvitation, signInOnStub, stub } from './helpers';

// F-004 public invitation pages against the stub (AC-3, AC-4, AC-5).
test.beforeEach(async () => {
  await stub('/__stub/reset', {});
});

test('AC-5: valid preview in fr and ar, public, strict-origin referrer, no-store', async ({
  page,
}) => {
  const response = await page.goto(`/fr/invitations/${DEV_INVITATION_TOKEN}`);
  expect(response?.headers()['referrer-policy']).toBe('strict-origin');
  expect(response?.headers()['cache-control']).toBe('private, no-store');
  await expect(page.getByTestId('invitation-preview')).toHaveAttribute('data-state', 'VALID');
  await expect(page.getByTestId('invitation-organization')).toHaveText(
    'Vous êtes invité à rejoindre École El Amal en tant que Promoteur.',
  );
  await expect(page.locator('meta[name="referrer"]')).toHaveAttribute('content', 'strict-origin');

  await page.goto(`/ar/invitations/${DEV_INVITATION_TOKEN}`);
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByTestId('invitation-organization')).toHaveText(
    'أنت مدعو للانضمام إلى مدرسة الأمل بصفة الباعث.',
  );
});

test('AC-5: expired, used, revoked, unknown and unavailable links show a clear message', async ({
  page,
}) => {
  const cases = [
    ['EXPIRED', 'fr', 'Invitation expirée'],
    ['ACCEPTED', 'fr', 'Invitation déjà utilisée'],
    ['REVOKED', 'ar', 'تم إلغاء الدعوة'],
  ] as const;
  for (const [state, locale, title] of cases) {
    const token = await seedInvitation({ organizationId: ORG_C, email: `x.${state}@t.tn`, state });
    await page.goto(`/${locale}/invitations/${token}`);
    await expect(page.getByTestId('invitation-preview')).toHaveAttribute('data-state', state);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
    await expect(page.getByTestId('invitation-organization')).toHaveCount(0);
    await expect(page.getByTestId('request-account')).toHaveCount(0);
  }

  await page.goto(`/fr/invitations/${'x'.repeat(43)}`);
  await expect(page.getByTestId('invitation-preview')).toHaveAttribute('data-state', 'NOT_FOUND');

  await stub('/__stub/organizations/status', { organizationId: ORG_C, status: 'SUSPENDED' });
  const token = await seedInvitation({ organizationId: ORG_C, email: 'y@t.tn' });
  await page.goto(`/ar/invitations/${token}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('المؤسسة غير متاحة');
});

test('AC-3: "create my account" → 202 message; a second request → 429 wait message', async ({
  page,
}) => {
  await page.goto(`/fr/invitations/${DEV_INVITATION_TOKEN}`);
  await page.getByTestId('request-account').click();
  await expect(page.getByTestId('account-requested')).toContainText('consultez votre boîte mail');

  await page.reload();
  await page.getByTestId('request-account').click();
  await expect(page.getByTestId('account-error')).toHaveText(
    "Un email vient déjà d'être envoyé. Réessayez dans 5 min.",
  );

  await stub('/__stub/fail', {
    method: 'POST',
    path: '/api/v1/invitations/:token/account',
    status: 503,
    code: 'identity.providerUnavailable',
  });
  await page.goto(`/ar/invitations/${DEV_INVITATION_TOKEN}`);
  await page.getByTestId('request-account').click();
  await expect(page.getByTestId('account-error')).toHaveText(
    'خدمة الهوية غير متاحة. حاول مرة أخرى بعد قليل.',
  );
});

test('AC-4: existing user logs in from the preview, accepts, lands in setup in the new organization', async ({
  page,
}) => {
  // An account without membership (F-006: a staff account of another organization is refused).
  const token = await seedInvitation({ organizationId: ORG_C, email: 'newcomer@stub.local' });
  await page.goto(`/fr/invitations/${token}`);
  await page.getByTestId('login-to-accept').click();
  await signInOnStub(page, 'newcomer@stub.local');

  await expect(page).toHaveURL(`/fr/invitations/${token}/accept`);
  await expect(page.getByTestId('invitation-organization')).toContainText('École Ennour');
  await page.getByTestId('accept-invitation').click();

  // F-101: /setup resumes at the first step of the new (empty) organization.
  await expect(page).toHaveURL('/fr/setup/organization');
  await expect(page.getByTestId('setup-page')).toContainText('Assistant de configuration');
  await expect(page.getByTestId('header-organization')).toHaveText('École Ennour');
  await expect(page.getByTestId('setup-organization')).toContainText('École Ennour');

  // The invitation is now used.
  await page.goto(`/fr/invitations/${token}`);
  await expect(page.getByTestId('invitation-preview')).toHaveAttribute('data-state', 'ACCEPTED');
});

test('the accept page without session starts a login and comes back (Keycloak redirect case)', async ({
  page,
}) => {
  const token = await seedInvitation({
    organizationId: ORG_C,
    email: 'newcomer@stub.local',
    language: 'ar',
  });
  await page.goto(`/ar/invitations/${token}/accept`);
  await expect(page.getByTestId('ui-locales')).toHaveText('ar');
  await signInOnStub(page, 'newcomer@stub.local');
  await expect(page).toHaveURL(`/ar/invitations/${token}/accept`);
  await page.getByTestId('accept-invitation').click();
  // Home → /setup → first step: two redirects, slow on a loaded machine.
  await expect(page).toHaveURL('/ar/setup/organization', { timeout: 15_000 });
  await expect(page.getByTestId('header-organization')).toHaveText('مدرسة النور');
});

test('email mismatch: translated message and a logout button, nothing created', async ({
  page,
}) => {
  const token = await seedInvitation({ organizationId: ORG_C, email: 'someone.else@t.tn' });
  await page.goto(`/fr/invitations/${token}/accept`);
  await signInOnStub(page, 'owner.a@myschool.local');
  await page.getByTestId('accept-invitation').click();
  await expect(page.getByTestId('accept-error')).toContainText(
    'Connectez-vous avec le compte invité',
  );
  await expect(page.getByTestId('accept-logout')).toBeVisible();

  await page.goto('/fr');
  await expect(page.getByTestId('header-organization')).toHaveText('École Les Oliviers');
  await page.goto(`/fr/invitations/${token}`);
  await expect(page.getByTestId('invitation-preview')).toHaveAttribute('data-state', 'VALID');
  // owner.a still only has organization A.
  await expect(page.getByTestId('tenant-switcher')).toHaveCount(0);
});

// F-006 AC-6/AC-7 (ADR-0013): teacher.a (TEACHER @ A) is invited as owner of another organization.
for (const [locale, message, organization] of [
  [
    'fr',
    'Ce compte appartient déjà à une autre organisation. Demandez une invitation avec une autre adresse e-mail.',
    'École Les Oliviers',
  ],
  ['ar', 'هذا الحساب مرتبط بمؤسسة أخرى. اطلب دعوة بعنوان بريد إلكتروني آخر.', 'مدرسة الزياتين'],
] as const) {
  test(`account in another organization (${locale}): refused with a logout, nothing changes`, async ({
    page,
  }) => {
    const token = await seedInvitation({
      organizationId: ORG_C,
      email: 'teacher.a@myschool.local',
      language: locale,
    });
    await page.goto(`/${locale}/invitations/${token}/accept`);
    await signInOnStub(page, 'teacher.a@myschool.local');
    await expect(page).toHaveURL(`/${locale}/invitations/${token}/accept`);
    await page.getByTestId('accept-invitation').click();

    await expect(page.getByTestId('accept-error')).toHaveText(message);
    await expect(page.getByTestId('accept-error')).toHaveAttribute(
      'data-code',
      'invitation.accountInOtherOrganization',
    );
    await expect(page.getByTestId('accept-logout')).toBeVisible();
    await expect(page.getByTestId('accept-invitation')).toHaveCount(0);
    await expect(page).toHaveURL(`/${locale}/invitations/${token}/accept`);

    // The invitation stays pending and the active organization is unchanged (no tenant switch).
    await page.goto(`/${locale}/invitations/${token}`);
    await expect(page.getByTestId('invitation-preview')).toHaveAttribute('data-state', 'VALID');
    await page.goto(`/${locale}`);
    await expect(page.getByTestId('header-organization')).toHaveText(organization);
    await expect(page.getByTestId('tenant-switcher')).toHaveCount(0);

    const { audit } = (await stub('/__stub/platform')) as {
      audit: Array<{ action: string; outcome: string; errorCode: string | null }>;
    };
    expect(audit).toContainEqual(
      expect.objectContaining({
        action: 'invitation.accepted',
        outcome: 'denied',
        errorCode: 'invitation.accountInOtherOrganization',
      }),
    );
  });
}

// Regression (F-004 defect found in F-006): with `no-referrer` the browser sent `Origin: null` on the
// logout POST and `/auth/logout` (ADR-0008 §4) refused it. Invitation pages now use `strict-origin` (origin only, never the token path).
test('logout from the accept page reaches the login page', async ({ page }) => {
  const token = await seedInvitation({ organizationId: ORG_C, email: 'teacher.a@myschool.local' });
  await page.goto(`/fr/invitations/${token}/accept`);
  await signInOnStub(page, 'teacher.a@myschool.local');
  await page.getByTestId('accept-invitation').click();
  await page.getByTestId('accept-logout').click();
  await expect(page.getByRole('heading', { name: 'Stub Keycloak login' })).toBeVisible({
    timeout: 15_000,
  });
});
