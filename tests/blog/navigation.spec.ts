import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/live2d**', (route) => route.abort());
  await page.route('**/api/site-profile', (route) =>
    route.fulfill({ json: { version: 1, revision: '', updatedAt: '', name: 'Reader', signature: '', links: [], assets: {} } }),
  );
});

test('the initial language survives hydration and an in-page language change', async ({ page }) => {
  const issues: string[] = [];
  page.on('pageerror', (error) => issues.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && /hydrat|didn't match/i.test(message.text())) issues.push(message.text());
  });

  const response = await page.goto('/en/post/getting-started');
  const html = await response?.text();
  expect(html).toContain('aria-label="Personal links"');
  expect(html).toContain('aria-label="Search"');
  const header = page.locator('#site-header');
  const logo = header.locator('a:visible').filter({ has: page.locator('img') });
  const summary = page.locator('[aria-controls="summary-panel-content"]');
  await expect(summary).toContainText('Summary');
  await expect(page.locator('main .sidebar-name')).toHaveText('Reader');
  await expect(header.getByRole('button', { name: 'Search', exact: true })).toBeVisible();
  await expect(logo).toHaveAttribute('href', '/en/');

  const language = header.getByRole('button', { name: /English/ });
  await language.focus();
  await page.keyboard.press('Enter');
  const japanese = page.getByRole('link', { name: '日本語', exact: true });
  await expect(japanese).toHaveAttribute('href', '/ja/post/getting-started');
  await japanese.click();
  await expect(page).toHaveURL(/\/ja\/post\/getting-started\/?$/);
  await expect(header.getByRole('button', { name: '検索', exact: true })).toBeVisible();
  await expect(logo).toHaveAttribute('href', '/ja/');
  await expect(summary).toContainText('概要');
  await summary.click();
  await expect(page.locator('details[open] > #summary-panel-content')).toBeVisible();
  await logo.click();
  await expect(page).toHaveURL(/\/ja\/?$/);
  await expect(header.getByRole('button', { name: /日本語/ })).toBeVisible();
  expect(issues).toEqual([]);
});

test('the phone logo keeps readers in the current language on articles and lists', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/en/post/getting-started');
  const logo = page.locator('#site-header a:visible').filter({ has: page.locator('img') });
  await expect(logo).toHaveAttribute('href', '/en/');
  await logo.click();
  await expect(page).toHaveURL(/\/en\/?$/);
  await expect(logo).toHaveAttribute('href', '/en/');
  await expect(page.locator('#site-header').getByRole('button', { name: 'Search', exact: true })).toBeVisible();
});

test('leaving a fresh article immediately keeps search, Back and the next article tools available', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/en/post/getting-started');
  const header = page.locator('#site-header');
  await header
    .locator('a:visible')
    .filter({ has: page.locator('img') })
    .click();
  await expect(page).toHaveURL(/\/en\/?$/);
  await header.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByRole('searchbox')).toBeFocused();
  await page.keyboard.press('Escape');
  await page.goBack();
  await expect(page).toHaveURL(/\/en\/post\/getting-started\/?$/);
  await expect(page.locator('.code-block-wrapper button').first()).toBeVisible();
  await expect(page.getByRole('searchbox')).toBeHidden();
  expect(await page.pageErrors()).toEqual([]);
});

test('the outline follows the last tab click, including a quick reversal and window resize', async ({ page }) => {
  await page.goto('/post/astro-koharu-guide');
  const rail = page.locator('main .page-home-sider');
  const outline = rail.locator('.toc-container');
  await expect(outline).toBeVisible();
  await expect(page.locator('.toc-container')).toHaveCount(1);
  const info = rail.getByRole('button', { name: '站点概览' });
  const contents = rail.getByRole('button', { name: '文章目录' });
  await expect(contents).toHaveAttribute('aria-pressed', 'true');

  await info.focus();
  await page.keyboard.press('Space');
  await expect(info).toHaveAttribute('aria-pressed', 'true');
  await contents.focus();
  await page.keyboard.press('Enter');
  await expect(contents).toHaveAttribute('aria-pressed', 'true');
  // Wait past the old delayed hide, including when transitions are disabled.
  await page.waitForTimeout(250);
  await expect(outline).toBeVisible();
  await expect(rail.locator('.sider-slot:not(.hidden)')).toHaveAttribute('data-slot-type', 'directory');

  await rail.getByRole('button', { name: '系列文章' }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.toc-container')).toHaveCount(0);
  await page.locator('#mobile-menu-container button').click();
  const drawer = page.locator('#mobile-drawer');
  await expect(drawer.getByRole('button', { name: '系列文章' })).toHaveAttribute('aria-pressed', 'true');
  await drawer.getByRole('button', { name: '文章目录' }).click();
  await expect(drawer.locator('.toc-container')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveJSProperty('inert', true);
  await expect(drawer.locator('.toc-container')).not.toBeInViewport();
  await page.setViewportSize({ width: 1280, height: 840 });
  await expect(outline).toBeVisible();
  await expect(contents).toHaveAttribute('aria-pressed', 'true');
});

test('heading tracking ignores surrounding navigation and refreshes in-place article content', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/post/astro-koharu-guide');
  const outline = page.locator('main .toc-container');
  const target = outline.locator('a.heading-link[data-level="2"]').nth(2);
  await expect(target).toBeVisible();
  const hash = await target.getAttribute('href');
  if (!hash) throw new Error('Missing article fragment');
  await target.click();
  await expect(outline.locator('a[aria-current="location"]')).toHaveAttribute('href', hash);
  await expect
    .poll(() =>
      page.evaluate((id) => Math.abs(document.getElementById(id)?.getBoundingClientRect().top ?? Infinity), hash.slice(1)),
    )
    .toBeLessThan(150);

  await page.evaluate(() => {
    const heading = document.createElement('h2');
    heading.textContent = 'New section';
    document.querySelector('article')?.append(heading);
    document.dispatchEvent(new Event('content:decrypted'));
  });
  await expect(outline.getByRole('link', { name: 'New section' })).toBeAttached();
  await expect(outline.locator('a[href^="#home-info-"]')).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('#site-header').getByRole('button', { name: '展开目录' })).toBeVisible();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await expect(page.locator('#site-header a:visible img')).toBeVisible();
});

test('a closed phone drawer leaves no focus stops or scroll lock behind', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/en/post/astro-koharu-guide');
  const toggle = page.locator('#mobile-menu-container button');
  const drawer = page.locator('#mobile-drawer');
  const overlay = page.locator('#drawer-overlay');
  const close = drawer.getByRole('button', { name: 'Close menu' });
  const root = page.locator('html');
  await expect(toggle).toHaveAccessibleName('Open menu');
  await expect(drawer).toHaveJSProperty('inert', true);
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(close).toBeFocused();
  await expect(root).toHaveCSS('overflow-y', 'hidden');
  await page.keyboard.press('Shift+Tab');
  expect(await drawer.evaluate((node) => node.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();
  await page.mouse.move(364, 433);
  await page.mouse.wheel(0, 810);
  await page.keyboard.press('Escape');
  await expect(toggle).toBeFocused();
  await expect(overlay).toBeHidden();
  await expect(root).toHaveCSS('overflow-y', 'auto');
  expect(await page.evaluate(() => window.scrollY)).toBe(0);

  await toggle.click();
  await expect(overlay).toBeVisible();
  await page.setViewportSize({ width: 1240, height: 860 });
  await expect(overlay).toBeHidden();
  await expect(drawer).toHaveJSProperty('inert', true);
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(root).toHaveCSS('overflow-y', 'auto');
  await expect(page.locator('body')).not.toHaveCSS('overflow-y', 'hidden');

  await page.setViewportSize({ width: 390, height: 844 });
  await toggle.click();
  await drawer.locator('a.heading-link').nth(2).click();
  await expect(overlay).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(500);
});

test('failed avatar and external icon requests still leave a usable public profile', async ({ page, baseURL }) => {
  const links = ['ri:github-fill', 'ri:github-line'].map((icon, index) => ({
    id: String(index),
    icon,
    label: index ? 'Custom link' : 'GitHub',
    url: 'https://example.com/',
    color: '#456',
  }));
  await page.route('**/api/site-profile', (route) =>
    route.fulfill({
      json: {
        version: 1,
        revision: 'test',
        name: '星影',
        signature: '',
        links,
        assets: {},
      },
    }),
  );
  await page.route('**/api/site-assets/avatar*', (route) => route.abort());
  // Iconify can retry against mirrors with unrelated domain names. A real
  // response from one of them would make the initials check network-dependent.
  const origin = new URL('/', baseURL).origin;
  await page.route(
    (url) => url.origin !== origin,
    (route) => route.abort(),
  );
  await page.goto('/en/');
  const rail = page.locator('main .sidebar-profile');
  await expect(rail.locator('.sidebar-monogram')).toHaveText('星');
  await expect(rail.locator('.sidebar-avatar')).toHaveCSS('width', '88px');
  await expect(rail.getByRole('link', { name: 'GitHub' }).locator('svg')).toBeVisible();
  await expect(rail.getByRole('link', { name: 'Custom link' })).toHaveText('C');
});
