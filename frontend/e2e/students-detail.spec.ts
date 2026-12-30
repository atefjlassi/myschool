import { expect, test } from '@playwright/test';
import { choose, login, settled, stub } from './helpers';
import {
  AHMED,
  DIRECTOR_E1,
  FAMILY_BEN_SALAH,
  MALEK,
  openDialog,
  openMore,
  OWNER,
  SECRETARY_E1,
  YASSINE,
} from './students-helpers';

// F-102 student detail, dialogs and Historique (design §3.4–§3.6) on the stub.
test.beforeEach(async () => {
  await stub('/__stub/reset', {});
});

test('AC-21: edit completes the Arabic names; a stale version offers "Recharger"', async ({
  page,
}) => {
  await login(page, SECRETARY_E1, `/fr/students/${YASSINE}`);
  await expect(page.getByTestId('student-title')).toHaveText('Yassine Ben Salah');
  await openDialog(page, 'student-edit', 'edit-dialog');
  const dialog = page.getByTestId('edit-dialog');
  // SECRETARY: the matricule is read-only in the dialog.
  await expect(dialog.getByTestId('e-matricule')).toHaveCount(0);
  await dialog.locator('#e-notes').fill('Arrivé en septembre.');
  await dialog.getByTestId('edit-save').click();
  await expect(page.getByTestId('done-status')).toHaveText('Modifications enregistrées.');
  await expect(page.getByTestId('identity-card')).toContainText('Arrivé en septembre.');

  await stub('/__stub/fail', {
    method: 'PATCH',
    path: `/api/v1/students/${YASSINE}`,
    status: 409,
    code: 'resource.conflict',
  });
  await page.getByTestId('student-edit').click();
  await page.getByTestId('edit-dialog').locator('#e-notes').fill('Autre texte');
  await page.getByTestId('edit-save').click();
  await expect(page.getByTestId('edit-error')).toContainText('modifiées entre-temps');
  await expect(page.getByTestId('edit-reload')).toBeVisible();
});

test('AC-22: a secretary archives; only a director restores', async ({ page, browser }) => {
  await login(page, SECRETARY_E1, `/fr/students/${YASSINE}`);
  await openMore(page, 'action-archive');
  const dialog = page.getByTestId('archive-dialog');
  await dialog.getByTestId('archive-date').fill('2999-01-01');
  await dialog.getByTestId('archive-confirm').click();
  await expect(dialog.getByTestId('archive-date-error')).toHaveText(
    'La date ne peut pas être dans le futur.',
  );
  await expect(dialog.getByTestId('archive-reason-error')).toHaveText('Choisissez un motif.');
  await dialog.getByTestId('archive-date').fill('2026-11-15');
  await dialog.getByTestId('archive-reason-TRANSFERRED').check();
  await dialog.getByTestId('archive-confirm').click();
  await expect(page.getByTestId('done-status')).toHaveText('Élève archivé.');
  // Design §6: focus goes to the <h1> while the status is announced.
  await expect(page.getByTestId('student-title')).toBeFocused();
  await expect(page.getByTestId('archived-banner')).toContainText(
    'Élève archivé le 15 novembre 2026. Motif : Transfert vers une autre école.',
  );
  await expect(page.getByTestId('student-restore')).toHaveCount(0); // SECRETARY cannot restore

  // Gone from the default list, found with the archived filter.
  await page.goto('/fr/students?q=Yassine');
  await expect(page.getByTestId('students-no-result')).toBeVisible();
  await page.getByTestId('search-archived').click();
  await expect(page.getByTestId('student-row')).toHaveCount(1);
  await expect(page.getByTestId('badge-archived')).toBeVisible();

  const director = await browser.newPage();
  await login(director, DIRECTOR_E1, `/fr/students/${YASSINE}`);
  await openDialog(director, 'student-restore', 'restore-dialog');
  await director.getByTestId('restore-dialog-confirm').click();
  // F-104 AC-38: the subscriptions do not come back with the student.
  await expect(director.getByTestId('done-status')).toHaveText(
    'Élève restauré : il est de nouveau actif. Pensez à ses abonnements (cantine, transport…), dans l’onglet Frais.',
  );
  await expect(director.getByTestId('student-title')).toBeFocused();
  await expect(director.getByTestId('badge-active')).toBeVisible();
  await director.close();
});

test('AC-23: deleting a referenced student is refused and offers to archive', async ({ page }) => {
  await login(page, OWNER, `/fr/students/${AHMED}`);
  await openMore(page, 'action-delete');
  await expect(page.getByTestId('delete-dialog')).toContainText(
    'Le matricule 00003 ne sera jamais réattribué.',
  );
  await page.getByTestId('delete-dialog-confirm').click();
  const inUse = page.getByTestId('in-use-dialog');
  await expect(inUse).toContainText('Suppression impossible');
  await inUse.getByTestId('in-use-deactivate').click();
  await expect(page.getByTestId('archive-dialog')).toBeVisible();
});

test('AC-12/AC-23: move the last child to another family, then delete the empty family', async ({
  page,
}) => {
  await login(page, OWNER, `/fr/students/${MALEK}`);
  await openMore(page, 'action-move');
  const dialog = page.getByTestId('move-dialog');
  await expect(dialog.getByTestId('move-empty-left')).toContainText(
    "La Famille Chaabane n'aura plus d'élève.",
  );
  await dialog.getByTestId('move-search').fill('zzzz');
  await expect(dialog.getByTestId('move-no-match')).toBeVisible();
  await dialog.getByTestId('move-search').fill('20 000 101');
  await dialog.getByTestId('move-option').first().getByRole('radio').check();
  await dialog.getByTestId('move-confirm').click();
  await expect(page.getByTestId('done-status')).toHaveText(
    'Élève déplacé vers la Famille Ben Salah.',
  );
  await expect(page.getByTestId('open-family')).toHaveAttribute(
    'href',
    `/fr/families/${FAMILY_BEN_SALAH}`,
  );

  // The search also finds Ben Salah now (Malek Chaabane is there): look among the empty families.
  await page.goto('/fr/families?q=Chaabane&filter=WITHOUT_ACTIVE_STUDENT');
  await page.getByTestId('family-name').click();
  await expect(page.getByTestId('family-no-student')).toBeVisible();
  await page.getByTestId('family-delete').click();
  await page.getByTestId('family-delete-dialog-confirm').click();
  await expect(page).toHaveURL('/fr/families?done=deleted');
  await expect(page.getByTestId('done-status')).toHaveText('Famille supprimée.');
  await expect(page.getByTestId('families-title')).toBeFocused();
});

test('AC-24: the owner changes the establishment; AC-33: Historique with former staff and denied', async ({
  page,
}) => {
  await login(page, OWNER, `/fr/students/${YASSINE}`);
  await page.getByTestId('tab-history').click();
  await expect(page).toHaveURL(`/fr/students/${YASSINE}?tab=history`);
  const rows = page.getByTestId('history-row');
  await expect(rows.first()).toContainText('A consulté la fiche'); // this very visit
  await expect(page.getByTestId('history-former')).toHaveText('Ancien membre du personnel');
  await expect(page.getByTestId('history-denied')).toHaveText('Refusé');

  await page.getByTestId('tab-file').click();
  await openMore(page, 'action-establishment');
  await choose(page.getByTestId('est-new'), { label: 'Lycée Les Oliviers' });
  await page.getByTestId('establishment-confirm').click();
  await expect(page.getByTestId('done-status')).toHaveText('Établissement modifié.');
  await expect(page.getByTestId('fact-establishment')).toHaveText('Lycée Les Oliviers');
});

test('AR: student detail in Arabic, archived banner and history labels', async ({ page }) => {
  await login(page, DIRECTOR_E1, '/ar/students/0193b1c2-7a00-7000-8000-000000000c08');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByTestId('student-title')).toHaveText('نور الدريدي');
  await expect(page.getByTestId('archived-banner')).toContainText('السبب: مغادرة');
  await page.getByTestId('tab-history').click();
  await expect(page.getByTestId('history-row').first()).toContainText('الاطلاع على الملف');
});

test('AC-23: deleting an unreferenced student lands on the list, focus on its <h1>', async ({
  page,
}) => {
  await login(page, OWNER, '/fr/students/0193b1c2-7a00-7000-8000-000000000c04');
  await openMore(page, 'action-delete');
  await page.getByTestId('delete-dialog-confirm').click();
  await expect(page).toHaveURL('/fr/students?done=deleted');
  await expect(page.getByTestId('done-status')).toHaveText('Fiche supprimée.');
  await expect(page.getByTestId('students-title')).toBeFocused();
});

test('375 px: dialogs are bottom sheets with full-width buttons (design §2, §6)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await login(page, SECRETARY_E1, `/fr/students/${YASSINE}`);
  await openMore(page, 'action-archive');
  const dialog = page.getByTestId('archive-dialog');
  await expect(dialog).toBeVisible();
  await expect(async () => {
    const box = (await dialog.boundingBox())!;
    expect(Math.round(box.x)).toBe(0);
    expect(Math.round(box.width)).toBe(375);
    expect(Math.round(box.y + box.height)).toBe(812);
  }).toPass({ timeout: 5_000 });
  await settled(page);
  const confirm = (await dialog.getByTestId('archive-confirm').boundingBox())!;
  expect(confirm.width).toBeGreaterThan(300);
  expect(confirm.height).toBeGreaterThanOrEqual(44);
});
