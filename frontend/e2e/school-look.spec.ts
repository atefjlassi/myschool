import { expect, type Page, test } from '@playwright/test';
import { login, stub } from './helpers';
import { OWNER, SECRETARY_E1, YASSINE } from './students-helpers';

test.beforeEach(async () => {
  await stub('/__stub/reset', {});
});

const writes = (page: Page) => expect(page.getByTestId('home-board')).toHaveAttribute('data-play');
const still = (page: Page) =>
  expect(page.getByTestId('home-board')).not.toHaveAttribute('data-play');

for (const locale of ['fr', 'ar']) {
  test(`${locale}: the chalk writes itself once a day, then the board stays still`, async ({
    page,
  }) => {
    await login(page, OWNER, `/${locale}`);
    await writes(page);
    // Set once the page has hydrated.
    await expect
      .poll(async () => (await page.context().cookies()).some((c) => c.name === 'myschool_board'))
      .toBe(true);
    await page.reload();
    await still(page);
    await page.getByTestId('app-sidebar').getByTestId('nav-students').click();
    await expect(page.getByTestId('students-table')).toBeVisible();
    await page.goBack();
    await still(page);
    await expect(page.getByTestId('home-welcome')).toBeVisible();
  });
}

test('reduced motion: the board is complete at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await login(page, OWNER);
  await writes(page);
  const longest = await page.evaluate(() =>
    Math.max(
      ...document.getAnimations().map((a) => Number(a.effect?.getComputedTiming().endTime ?? 0)),
      0,
    ),
  );
  expect(longest).toBeLessThan(50);
});

test('the board opens a registration and a payment', async ({ page }) => {
  await login(page, SECRETARY_E1);
  await page.getByTestId('home-pay').click();
  await expect(page).toHaveURL('/fr/payments/new');
  await page.goBack();
  await page.getByTestId('home-new').click();
  await expect(page).toHaveURL('/fr/students/new');
});

test('the line under a title has the colour of its section', async ({ page }) => {
  await login(page, OWNER);
  const lines: string[] = [];
  for (const path of ['students', 'families', 'payments', 'classes']) {
    await page.goto(`/fr/${path}`);
    const title = page.getByRole('heading', { level: 1 });
    await expect(title).toBeVisible();
    lines.push(
      await title.evaluate((h1) => {
        const line = [h1, ...h1.querySelectorAll('*'), h1.parentElement!].find(
          (x) => getComputedStyle(x, '::after').maskImage !== 'none',
        );
        return line ? getComputedStyle(line, '::after').backgroundColor : 'no line';
      }),
    );
  }
  expect(lines).not.toContain('no line');
  expect(new Set(lines).size).toBe(4);
});

test('the menu highlight is in place at once, then slides to the page that opens', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const slides: string[] = [];
    Object.assign(window, { slides });
    addEventListener('transitionrun', (e) => {
      if ((e.target as HTMLElement).dataset.testid === 'nav-highlight') slides.push(e.propertyName);
    });
  });
  const slides = () => page.evaluate(() => (window as unknown as { slides: string[] }).slides);
  await login(page, OWNER);
  const sidebar = page.getByTestId('app-sidebar');
  const sitsOn = (item: string) =>
    expect
      .poll(async () => {
        const [mark, entry] = await Promise.all([
          sidebar.getByTestId('nav-highlight').boundingBox(),
          sidebar.getByTestId(item).boundingBox(),
        ]);
        return mark && entry ? Math.abs(mark.y - entry.y) + Math.abs(mark.x - entry.x) : Infinity;
      })
      .toBeLessThan(2);
  await sitsOn('nav-home');
  expect(await slides()).toEqual([]);
  await sidebar.getByTestId('nav-classes').click();
  await expect(page).toHaveURL('/fr/classes');
  await sitsOn('nav-classes');
  expect(await slides()).toContain('transform');
});

test('a student has the colour of the level, in the list and on the page', async ({ page }) => {
  await login(page, OWNER, '/fr/students');
  const ground = (disc: ReturnType<Page['getByTestId']>) =>
    disc.evaluate((el) => getComputedStyle(el).backgroundColor);
  const row = page.getByTestId('student-row').filter({ hasText: 'Yassine' });
  const inList = await ground(row.getByTestId('level-disc'));
  expect(inList).not.toBe('rgba(0, 0, 0, 0)');
  await page.goto(`/fr/students/${YASSINE}`);
  expect(await ground(page.getByTestId('level-disc').first())).toBe(inList);
});
