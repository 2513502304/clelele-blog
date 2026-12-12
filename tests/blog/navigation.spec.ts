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
  await expect(summary).toHaveAttribute('aria-expanded', 'true');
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
