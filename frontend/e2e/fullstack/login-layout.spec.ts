import { expect, type Page, test } from '@playwright/test';
import { KEYCLOAK } from './helpers';

// F-007 AC-1…3, AC-37, AC-39 on the real login page (spec §6.2 `login-layout`): split layout,
// mirrored in Arabic, collapsed band under 900 px, no horizontal scroll, 16 px inputs, 44 px hit
// areas, brand focus outline, keyboard order. Read-only: nobody signs in.

const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };

async function openLogin(page: Page, locale: 'fr' | 'ar') {
  await page.goto(`/${locale}`);
  await expect(page).toHaveURL(KEYCLOAK);
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
  await expect(page.locator('#kc-form-login')).toBeVisible();
}

async function box(page: Page, selector: string) {
  const b = await page.locator(selector).first().boundingBox();
  if (!b) throw new Error(`${selector} is not rendered`);
  return b;
}

for (const locale of ['fr', 'ar'] as const) {
  test(`AC-1/3 desktop (${locale}): form at the inline start, panel at the inline end`, async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP);
    await openLogin(page, locale);
    await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
    await expect(page.locator('.ms-panel')).toBeVisible();
    await expect(page.locator('.ms-panel [lang="fr"]').first()).toBeVisible();
    await expect(page.locator('.ms-panel [lang="ar"][dir="rtl"]').first()).toBeVisible();
    await expect(page.locator('main')).toHaveCount(1);
    await expect(page.locator('main h1')).toHaveCount(1);
    await expect(page.locator('footer')).toHaveText('© 2026 MySchool');

    const form = await box(page, '#kc-form-login');
    const panel = await box(page, '.ms-panel');
    expect(form.width).toBeLessThanOrEqual(400.5);
    if (locale === 'fr') expect(form.x + form.width).toBeLessThanOrEqual(panel.x);
    else expect(panel.x + panel.width).toBeLessThanOrEqual(form.x);
    // E-mail and password stay left-to-right in both languages (AC-3).
    await expect(page.locator('#username')).toHaveAttribute('dir', 'ltr');
    await expect(page.locator('#password')).toHaveAttribute('dir', 'ltr');
  });

  test(`AC-2 phone 390 px (${locale}): 112 px band, no horizontal scroll, 16 px inputs, 44 px targets`, async ({
    page,
  }) => {
    await page.setViewportSize(PHONE);
    await openLogin(page, locale);
    await expect(page.locator('.ms-panel')).toBeHidden();
    expect(Math.round((await box(page, '.ms-band')).height)).toBe(112);

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `horizontal scroll at ${width} px`).toBeLessThanOrEqual(0);
    }
    await page.setViewportSize(PHONE);

    for (const id of ['#username', '#password']) {
      const size = await page.locator(id).evaluate((el) => getComputedStyle(el).fontSize);
      expect(size, `${id} font-size`).toBe('16px');
    }
    const targets = [
      '#username',
      '#password',
      '#kc-login',
      '[data-ms-toggle]',
      'a[hreflang="fr"]',
      'a[hreflang="ar"]',
      'a[href*="reset-credentials"]',
    ];
    for (const selector of targets) {
      const b = await box(page, selector);
      expect(b.height, `${selector} height`).toBeGreaterThanOrEqual(44);
    }
  });
}

test('AC-37: 2 px solid focus outline in the primary colour on keyboard focus', async ({
  page,
}) => {
  await page.setViewportSize(DESKTOP);
  await openLogin(page, 'fr');
  await page.locator('a[hreflang="fr"]').focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  const outline = await page.evaluate(() => {
    const style = getComputedStyle(document.activeElement as Element);
    return {
      id: (document.activeElement as HTMLElement).id,
      width: style.outlineWidth,
      style: style.outlineStyle,
      color: style.outlineColor,
      offset: style.outlineOffset,
    };
  });
  expect(outline).toEqual({
    id: 'username',
    width: '2px',
    style: 'solid',
    color: 'rgb(35, 80, 136)',
    offset: '2px',
  });
});

test('AC-39: tab order — language switch → e-mail → password → show/hide → forgot → submit', async ({
  page,
}) => {
  await page.setViewportSize(DESKTOP);
  await openLogin(page, 'fr');
  await expect(page.locator('[data-ms-toggle]').first()).toBeVisible(); // revealed by JS
  // The skip link is the first focusable element (before the language switch) and targets <main>.
  const firstFocusable = await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>(
      'a[href], button:not([hidden]), input, [tabindex="0"]',
    );
    return el ? `${el.className}|${el.getAttribute('href')}` : null;
  });
  expect(firstFocusable).toBe('ms-skip|#ms-main');
  await expect(page.locator('a.ms-skip')).toHaveText('Aller au contenu');
  await page.locator('a[hreflang="fr"]').focus();
  const order: string[] = [];
  for (let i = 0; i < 7; i++) {
    order.push(
      await page.evaluate(() => {
        const el = document.activeElement as HTMLElement;
        if (el.id) return `#${el.id}`;
        if (el.hasAttribute('hreflang')) return `lang:${el.getAttribute('hreflang')}`;
        if (el.hasAttribute('data-ms-toggle')) return 'toggle';
        if (el.getAttribute('href')?.includes('reset-credentials')) return 'forgot';
        return el.outerHTML.slice(0, 60);
      }),
    );
    await page.keyboard.press('Tab');
  }
  expect(order).toEqual([
    'lang:fr',
    'lang:ar',
    '#username',
    '#password',
    'toggle',
    'forgot',
    '#kc-login',
  ]);

  // The show/hide button: real button, aria-pressed, aria-controls, switching label.
  const toggle = page.locator('[data-ms-toggle]').first();
  await expect(toggle).toHaveAttribute('type', 'button');
  await expect(toggle).toHaveAttribute('aria-controls', 'password');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(toggle).toHaveAttribute('aria-label', 'Afficher le mot de passe');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(toggle).toHaveAttribute('aria-label', 'Masquer le mot de passe');
  await expect(page.locator('#password')).toHaveAttribute('type', 'text');
});
