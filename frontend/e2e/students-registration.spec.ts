import { expect, test } from '@playwright/test';
import { choose, login, stub } from './helpers';
import {
  fillGuardian,
  fillStudent,
  OWNER,
  SECRETARY_E1,
  studentIdOf,
  YASSINE,
} from './students-helpers';

// F-102 registration (design §3.3, AC-1…AC-11) on the stub.
test.beforeEach(async () => {
  await stub('/__stub/reset', {});
});

test('AC-1/AC-2: a secretary registers a family with 2 guardians and lands on the student', async ({
  page,
}) => {
  await login(page, SECRETARY_E1, '/fr/students');
  await expect(page.getByTestId('students-table')).toBeVisible();
  await page.getByTestId('students-new').click();
  await expect(page).toHaveURL('/fr/students/new');
  await expect(page.getByTestId('s-matricule-auto')).toHaveCount(0); // SECRETARY: automatic

  await fillGuardian(page, 0, {
    phone: '55 111 222',
    relationship: 'MOTHER',
    lastNameFr: 'jaziri',
    firstNameFr: 'Sonia',
  });
  await page.getByTestId('guardian-add').click();
  await fillGuardian(page, 1, {
    relationship: 'FATHER',
    lastNameFr: 'Jaziri',
    firstNameFr: 'Karim',
  });
  await fillStudent(page, {
    lastNameFr: 'Jaziri',
    firstNameFr: 'Ilyes',
    birthDate: '2017-04-02',
    gender: 'MALE',
  });
  // AC-6: the missing Arabic names warn but never block.
  await expect(page.getByTestId('incomplete-callout')).toBeVisible();
  await page.getByTestId('registration-save').click();

  await studentIdOf(page);
  await expect(page.getByTestId('done-status')).toContainText('00015');
  await expect(page.getByTestId('student-title')).toHaveText('Ilyes Jaziri');
  const guardians = page.getByTestId('family-guardians');
  await expect(guardians).toContainText('Sonia Jaziri');
  await expect(guardians).toContainText('+216 55 111 222');
  await expect(guardians.getByTestId('badge-primary')).toHaveCount(1);
});

test('AC-3/AC-5: field errors are listed and kept on the inputs, values survive', async ({
  page,
}) => {
  await login(page, SECRETARY_E1, '/fr/students/new');
  await fillGuardian(page, 0, { relationship: 'FATHER', lastNameFr: 'بن', firstNameFr: 'Ali' });
  await fillStudent(page, { lastNameFr: 'Ben' });
  await page.getByTestId('registration-save').click();
  const summary = page.getByTestId('error-summary');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText(
    'Tuteur principal · Téléphone : Le tuteur principal doit avoir un téléphone.',
  );
  await expect(page.locator('#g0-lastNameFr-error')).toContainText('Lettres latines uniquement');
  await expect(page.locator('#s-firstNameFr-error')).toHaveText('Saisissez aussi le prénom.');
  await expect(page.getByTestId('s-lastNameFr')).toHaveValue('Ben');
});

test('AC-8/AC-11: a known phone offers the family; the student joins it (sibling mode)', async ({
  page,
}) => {
  await login(page, SECRETARY_E1, '/fr/students/new');
  await page.getByTestId('g0-phone').fill('20 000 101');
  const callout = page.getByTestId('known-phone');
  await expect(callout).toContainText('Ce numéro appartient à la Famille Ben Salah');
  await expect(page.getByTestId('registration-save')).toBeDisabled(); // answer first
  await expect(callout.getByTestId('child-in-scope')).toHaveCount(2);
  // AC-28: Amine is in the other establishment: name + establishment, no matricule.
  const amine = callout.getByTestId('child-out-of-scope');
  await expect(amine).toContainText('Ben Salah Amine');
  await expect(amine).toContainText('Lycée Les Oliviers');
  await expect(amine).not.toContainText('00013');

  await callout.getByTestId('known-phone-add').click();
  await expect(page.getByTestId('registration-title')).toHaveText(
    'Nouvel élève dans la Famille Ben Salah',
  );
  await expect(page.getByTestId('sibling-family')).toBeVisible();
  await fillStudent(page, {
    lastNameFr: 'Ben Salah',
    firstNameFr: 'Sarra',
    lastNameAr: 'بن صالح',
    firstNameAr: 'سارة',
    birthDate: '2020-01-10',
    gender: 'FEMALE',
  });
  await page.getByTestId('registration-save').click();
  await studentIdOf(page);
  await expect(page.getByTestId('done-status')).toContainText('00015');
  await expect(page.getByTestId('sibling-in-scope')).toHaveCount(2);
  await expect(page.getByTestId('sibling-out-of-scope')).toContainText('Autre établissement');
});

test('AC-9: "Ce n\'est pas cette famille" then saving anyway → phone in use on the field', async ({
  page,
}) => {
  await login(page, SECRETARY_E1, '/fr/students/new');
  await page.getByTestId('g0-phone').fill('20000101');
  await page.getByTestId('known-phone-not-this').click();
  await expect(page.getByTestId('known-phone-dismissed')).toContainText(
    "Un numéro ne peut appartenir qu'à un seul tuteur.",
  );
  await expect(page.getByTestId('g0-phone')).toBeFocused();
  await fillGuardian(page, 0, {
    relationship: 'FATHER',
    lastNameFr: 'Autre',
    firstNameFr: 'Parent',
  });
  await fillStudent(page, { lastNameFr: 'Autre', firstNameFr: 'Enfant' });
  await page.getByTestId('registration-save').click();
  await expect(page.locator('#g0-phone-error')).toHaveText(
    'Ce numéro est déjà utilisé par un autre tuteur.',
  );
  await expect(page).toHaveURL('/fr/students/new');
});

test('AC-10: a possible duplicate asks first; "not the same child" saves', async ({ page }) => {
  await login(page, OWNER, '/fr/students/new');
  await expect(page.getByTestId('s-matricule-auto')).toContainText('00015');
  await fillGuardian(page, 0, {
    phone: '55 333 444',
    relationship: 'FATHER',
    lastNameFr: 'Ben Salah',
    firstNameFr: 'Hedi',
  });
  await choose(page.getByTestId('s-establishmentId'), { label: 'École Les Oliviers' });
  await fillStudent(page, {
    lastNameFr: 'ben salah',
    firstNameFr: 'Yassine',
    birthDate: '2016-03-14',
  });
  await page.getByTestId('registration-save').click();

  const dialog = page.getByTestId('duplicate-dialog');
  await expect(dialog).toContainText('Doublon possible');
  await expect(dialog.getByTestId('duplicate-match')).toContainText('00001');
  await expect(dialog.getByTestId('duplicate-open')).toHaveAttribute(
    'href',
    `/fr/students/${YASSINE}`,
  );
  await expect(dialog.getByTestId('duplicate-back')).toBeFocused();
  await dialog.getByTestId('duplicate-confirm').click();
  const id = await studentIdOf(page);
  expect(id).not.toBe(YASSINE);
  await expect(page.getByTestId('done-status')).toContainText('00015');
});

test('AR: registration in Arabic (RTL), Arabic names right-to-left, known family callout', async ({
  page,
}) => {
  await login(page, SECRETARY_E1, '/ar/students/new');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByTestId('registration-title')).toHaveText('تسجيل جديد');
  await expect(page.getByTestId('g0-lastNameFr')).toHaveAttribute('dir', 'ltr');
  await expect(page.getByTestId('g0-phone')).toHaveAttribute('dir', 'ltr');
  await page.getByTestId('g0-phone').fill('20 000 103');
  await expect(page.getByTestId('known-phone')).toContainText('هذا الرقم يخصّ عائلة الغربي');
  await page.getByTestId('known-phone-not-this').click();
  await page.getByTestId('g0-phone').fill('55 777 888');
  await fillGuardian(page, 0, {
    relationship: 'MOTHER',
    lastNameAr: 'الجزيري',
    firstNameAr: 'سنية',
  });
  await fillStudent(page, {
    lastNameAr: 'الجزيري',
    firstNameAr: 'إلياس',
    birthDate: '2018-06-01',
    gender: 'MALE',
  });
  await page.getByTestId('registration-save').click();
  await studentIdOf(page);
  await expect(page.getByTestId('done-status')).toContainText('00015');
  await expect(page.getByTestId('student-title')).toHaveText('إلياس الجزيري');
});

test('before the page is ready the fields are disabled, so nothing typed is lost', async ({
  page,
  browser,
}) => {
  await login(page, SECRETARY_E1, '/fr/students/new');
  await expect(page.getByTestId('g0-phone')).toBeEnabled();

  // Same page without JavaScript = the HTML as it is before hydration.
  const context = await browser.newContext({
    javaScriptEnabled: false,
    storageState: await page.context().storageState(),
  });
  const raw = await context.newPage();
  await raw.goto(page.url());
  await expect(raw.getByTestId('g0-phone')).toBeDisabled();
  await context.close();
});
