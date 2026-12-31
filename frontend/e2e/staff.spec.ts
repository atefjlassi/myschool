import AxeBuilder from '@axe-core/playwright';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { choose, login, ORG_A, seedInvitation, settled, signInOnStub, stub } from './helpers';
import { DIRECTOR_A1, EST_A1, EST_A2 } from './setup-helpers';
import { openDialog } from './students-helpers';

// F-107 staff accounts on the stub. Les Oliviers has two schools, an owner (Sami Trabelsi), a director
// of the first one (Ridha Jaziri), a secretary (Amel Chebbi), an accountant (Hatem Ayadi), a teacher
// (Karim Haddad, F-111) and somebody with two accesses (Rim Belhaj).
const OWNER = 'owner.a@myschool.local';
const OWNER_ID = '0193b1c2-7a00-7000-8000-000000000102';
const DIRECTOR_ID = '0193b1c2-7a00-7000-8000-0000000001d2';
const SECRETARY = 'secretary.a@stub.local';
const NEWCOMER = 'newcomer@stub.local';

test.beforeEach(async () => {
  await stub('/__stub/reset', {});
});

const table = (page: Page) => page.getByTestId('staff-table');
const row = (page: Page, text: string) =>
  table(page).getByTestId('staff-row').filter({ hasText: text });

async function openMenu(row: Locator, item: string) {
  const target = row.page().getByTestId(item);
  await expect(async () => {
    if (!(await target.isVisible())) await row.getByTestId('staff-menu').click({ timeout: 1_000 });
    await expect(target).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  await target.click();
}

async function fillInvitation(page: Page, email: string, role: string, school?: string) {
  await openDialog(page, 'staff-invite', 'invite-dialog');
  const dialog = page.getByTestId('invite-dialog');
  await dialog.locator('#staff-email').fill(email);
  await dialog.getByTestId(`staff-role-${role}`).click();
  if (school) await choose(dialog.getByTestId('staff-place'), school);
  return dialog;
}

const noViolations = async (page: Page) => {
  await settled(page);
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
};

test('AC-7, AC-16, AC-17: the owner invites a secretary, who works in one school the same day', async ({
  page,
  browser,
}) => {
  await login(page, OWNER);
  const sidebar = page.getByTestId('app-sidebar');
  await sidebar.getByTestId('nav-settings').click();
  await sidebar.getByTestId('nav-settings-staff').click();
  await expect(page).toHaveURL('/fr/settings/staff');
  await expect(table(page).getByTestId('staff-row')).toHaveCount(6);

  const dialog = await fillInvitation(page, NEWCOMER, 'SECRETARY', EST_A1);
  await dialog.getByTestId('invite-submit').click();
  const link = await page.getByTestId('invitation-link').inputValue();
  expect(link).toMatch(/\/fr\/invitations\/[\w-]{43}$/);
  await page.getByTestId('invitation-link-close').click();
  await expect(row(page, NEWCOMER)).toContainText('Invité');
  await expect(row(page, NEWCOMER)).toContainText('École Les Oliviers');

  const other = await browser.newContext();
  const invited = await other.newPage();
  await invited.goto(link);
  await expect(invited.getByTestId('invitation-organization')).toContainText('Secrétaire');
  await invited.getByTestId('login-to-accept').click();
  await signInOnStub(invited, NEWCOMER);
  await invited.getByTestId('accept-invitation').click();
  // the home page, not the setup wizard, with the menus of the role
  await expect(invited).toHaveURL('/fr');
  await expect(invited.getByTestId('nav-students')).toBeVisible();
  await expect(invited.getByTestId('nav-settings')).toHaveCount(0);
  await other.close();

  await page.reload();
  await expect(row(page, 'Nouveau Compte')).toContainText('Secrétaire');
  await expect(row(page, 'Nouveau Compte').getByText('Invité')).toHaveCount(0);
});

test('AC-10, AC-11, AC-13: refusals stay beside the e-mail; an e-mail that does not leave', async ({
  page,
}) => {
  await login(page, OWNER, '/fr/settings/staff');
  let dialog = await fillInvitation(page, SECRETARY, 'SECRETARY', EST_A1);
  await dialog.getByTestId('invite-submit').click();
  await expect(dialog.getByTestId('staff-email-error')).toContainText(
    'Cette personne est déjà secrétaire à École Les Oliviers.',
  );
  await dialog.locator('#staff-email').fill('fail@exemple.tn');
  await dialog.getByTestId('invite-submit').click();
  await expect(page.getByTestId('invitation-email-failed')).toContainText('Copiez le lien');
  await page.getByTestId('invitation-link-close').click();

  dialog = await fillInvitation(page, 'fail@exemple.tn', 'SECRETARY', EST_A2);
  await dialog.getByTestId('invite-submit').click();
  await expect(dialog.getByTestId('staff-email-error')).toContainText(
    'Une invitation attend déjà une réponse',
  );
});

test('AC-14: an expired invitation is sent again, then cancelled', async ({ page }) => {
  await seedInvitation({
    organizationId: ORG_A,
    email: 'mourad@exemple.tn',
    role: 'ACCOUNTANT',
    establishmentId: EST_A2,
    sentBy: OWNER_ID,
    state: 'EXPIRED',
  });
  await login(page, OWNER, '/fr/settings/staff');
  const mourad = row(page, 'mourad@exemple.tn');
  await expect(mourad).toContainText('Invitation expirée');
  await openMenu(mourad, 'staff-menu-resend');
  await expect(page.getByTestId('invitation-link-dialog')).toBeVisible();
  await page.getByTestId('invitation-link-close').click();
  await expect(mourad).toContainText('jusqu’au');

  await openMenu(mourad, 'staff-menu-cancel');
  await page.getByTestId('cancel-dialog-confirm').click();
  await expect(page.getByTestId('staff-done')).toHaveText("L'invitation est annulée.");
  await expect(mourad).toHaveCount(0);
});

test('AC-20, AC-30: add, change and remove an access, and read it in the Historique', async ({
  page,
}) => {
  await login(page, OWNER, '/fr/settings/staff');
  await row(page, 'Amel Chebbi').getByRole('link').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Amel Chebbi');
  await expect(page.getByTestId('member-access')).toHaveCount(1);

  await openDialog(page, 'member-add', 'access-dialog');
  await page.getByTestId('staff-role-ACCOUNTANT').click();
  await choose(page.getByTestId('staff-place'), EST_A2);
  await page.getByTestId('access-submit').click();
  await expect(page.getByTestId('member-access')).toHaveCount(2);

  await page.getByTestId('access-change').nth(1).click();
  await choose(page.getByTestId('staff-place'), 'all');
  await page.getByTestId('access-submit').click();
  await expect(page.getByTestId('member-access').nth(1)).toContainText('Toutes les écoles');

  await page.getByTestId('access-remove').first().click();
  await expect(page.getByTestId('remove-left')).toContainText('Toutes les écoles');
  await page.getByTestId('remove-dialog-confirm').click();
  await expect(page.getByTestId('member-access')).toHaveCount(1);

  const events = page.getByTestId('history-event');
  await expect(events).toHaveCount(3);
  await expect(events.nth(0)).toContainText("Sami Trabelsi a arrêté l'accès");
  await expect(events.nth(1)).toContainText(
    "a changé l'école : Lycée Les Oliviers → Toutes les écoles",
  );
  await expect(events.nth(2)).toContainText("a ajouté l'accès");
});

test('AC-22, AC-23, AC-27: a stop has effect on the next click; the access can be given back', async ({
  page,
  browser,
}) => {
  const other = await browser.newContext();
  const secretary = await other.newPage();
  await login(secretary, SECRETARY);

  await login(page, OWNER, '/fr/settings/staff');
  await openMenu(row(page, 'Amel Chebbi'), 'staff-menu-stop');
  await expect(page.getByTestId('stop-dialog')).toContainText(
    "Amel Chebbi n'aura plus accès à École Les Oliviers, dès maintenant.",
  );
  await page.getByTestId('stop-dialog-confirm').click();
  await expect(page.getByTestId('staff-done')).toBeVisible();
  await expect(row(page, 'Amel Chebbi')).toHaveCount(0);

  await secretary.getByTestId('nav-students').click();
  await expect(secretary.getByTestId('access-stopped')).toBeVisible();
  await secretary.goto('/ar');
  await expect(secretary.getByRole('heading', { level: 1 })).toHaveText('تم إيقاف دخولك');
  await expect(secretary.getByTestId('app-sidebar')).toHaveCount(0);
  await noViolations(secretary);
  await secretary.getByTestId('access-stopped-logout').click();
  await expect(secretary.getByTestId('access-stopped')).toHaveCount(0);
  await other.close();

  await page.getByTestId('staff-tab-stopped').click();
  await expect(row(page, 'Amel Chebbi')).toContainText('par Sami Trabelsi');
  await row(page, 'Amel Chebbi').getByTestId('staff-again').click();
  await page.getByTestId('staff-role-SECRETARY').click();
  await choose(page.getByTestId('staff-place'), EST_A1);
  await page.getByTestId('access-submit').click();
  await expect(page.getByTestId('staff-done')).toContainText('nouvel accès');
  await page.getByTestId('staff-tab-active').click();
  await expect(row(page, 'Amel Chebbi')).toBeVisible();
});

test('AC-19, AC-25: a director is stopped: their invitation is cancelled, its link says to ask the school', async ({
  page,
}) => {
  const token = await seedInvitation({
    organizationId: ORG_A,
    email: NEWCOMER,
    role: 'SECRETARY',
    establishmentId: EST_A1,
    sentBy: DIRECTOR_ID,
  });
  await login(page, OWNER, `/fr/settings/staff/${DIRECTOR_ID}`);
  await openDialog(page, 'member-stop', 'stop-dialog');
  await expect(page.getByTestId('stop-invitations')).toContainText('1 invitation');
  await page.getByTestId('stop-dialog-confirm').click();
  await expect(page.getByTestId('member-stopped')).toBeVisible();

  await page.goto(`/fr/invitations/${token}`);
  await expect(page.getByTestId('invitation-state-message')).toContainText('Contactez votre école');
});

test('AC-4, AC-5, AC-8: a director sees and gives only what is theirs; a secretary nothing', async ({
  page,
  browser,
}) => {
  await login(page, DIRECTOR_A1);
  const sidebar = page.getByTestId('app-sidebar');
  await sidebar.getByTestId('nav-settings').click();
  await sidebar.getByTestId('nav-settings-staff').click();
  await expect(table(page).getByTestId('staff-row')).toHaveCount(4);
  await expect(page.getByTestId('staff-page')).not.toContainText('Sami Trabelsi');
  // Rim Belhaj is also the accountant of the other school: not shown
  await expect(row(page, 'Rim Belhaj')).toContainText('Secrétaire');
  await expect(row(page, 'Rim Belhaj')).not.toContainText('Comptable');
  await openDialog(page, 'staff-invite', 'invite-dialog');
  await expect(page.getByTestId('staff-role-DIRECTOR')).toHaveCount(0);
  await expect(page.getByTestId('staff-place-only')).toContainText('École Les Oliviers');

  // no Historique, and the page of an owner does not exist for them
  await page.goto('/fr/settings/staff/0193b1c2-7a00-7000-8000-0000000001d3');
  await expect(page.getByTestId('member-accesses')).toBeVisible();
  await expect(page.getByTestId('staff-history')).toHaveCount(0);
  await page.goto(`/fr/settings/staff/${OWNER_ID}`);
  await expect(page.getByTestId('staff-not-found')).toBeVisible();

  const other = await browser.newContext();
  const secretary = await other.newPage();
  await login(secretary, SECRETARY);
  await expect(secretary.getByTestId('nav-settings')).toHaveCount(0);
  await secretary.goto('/fr/settings/staff');
  await expect(secretary).toHaveURL('/fr/forbidden');
  await expect(secretary.getByTestId('forbidden-page')).toBeVisible();
  await other.close();
});

test('AC-33: a suspended organization reads the staff and changes nothing', async ({ page }) => {
  await stub('/__stub/organizations/status', { organizationId: ORG_A, status: 'SUSPENDED' });
  await login(page, OWNER, '/fr/settings/staff');
  await expect(table(page).getByTestId('staff-row')).toHaveCount(6);
  await expect(page.getByTestId('staff-invite')).toHaveCount(0);
  await expect(page.getByTestId('staff-menu')).toHaveCount(0);
});

for (const locale of ['fr', 'ar'] as const) {
  test(`accessibility (${locale}): list, invitation, person, stop`, async ({ page }) => {
    await seedInvitation({
      organizationId: ORG_A,
      email: 'leila@exemple.tn',
      role: 'SECRETARY',
      establishmentId: EST_A1,
      sentBy: OWNER_ID,
    });
    await login(page, OWNER, `/${locale}/settings/staff`);
    await expect(page.getByTestId('staff-invite')).toBeEnabled();
    await noViolations(page);
    await openDialog(page, 'staff-invite', 'invite-dialog');
    await noViolations(page);
    await page.goto(`/${locale}/settings/staff/${DIRECTOR_ID}`);
    await openDialog(page, 'member-stop', 'stop-dialog');
    await noViolations(page);
  });
}

test.describe('375 px', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('phone (ar): cards, folded filters, invitation from the bottom, no sideways scroll', async ({
    page,
  }) => {
    const width = () => page.evaluate(() => document.documentElement.scrollWidth);
    await login(page, OWNER, '/ar/settings/staff');
    await expect(page.getByTestId('staff-table')).toBeHidden();
    await expect(page.getByTestId('staff-card')).toHaveCount(6);
    expect(await width()).toBeLessThanOrEqual(375);
    await page.getByTestId('staff-filters-toggle').click();
    await choose(page.getByTestId('staff-filter-role'), 'DIRECTOR');
    await expect(page.getByTestId('staff-card')).toHaveCount(1);
    await openDialog(page, 'staff-invite', 'invite-dialog');
    await expect(page.getByTestId('staff-language-ar').getByRole('radio')).toBeChecked();
    await settled(page);
    const box = await page.getByTestId('invite-dialog').boundingBox();
    expect(Math.round(box!.y + box!.height)).toBe(812);
    await page.goto(`/ar/settings/staff/${DIRECTOR_ID}`);
    await expect(page.getByTestId('member-access')).toBeVisible();
    expect(await width()).toBeLessThanOrEqual(375);
  });
});
