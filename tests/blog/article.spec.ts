import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    return url.hostname === '127.0.0.1' && !url.pathname.startsWith('/api/') ? route.continue() : route.abort();
  });
});

test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map((error) => error.message)).toEqual([]);
});

test.describe('base article markup', () => {
  test.use({ javaScriptEnabled: false });
  test('an article summary can be read before scripts load', async ({ page }) => {
    await page.goto('/en/post/getting-started');
    const panel = page.locator('details[data-article-summary]');
    const body = panel.locator('#summary-panel-content');
    await expect(body).toBeHidden();
    await panel.locator('summary').focus();
    await page.keyboard.press('Enter');
    await expect(body).toBeVisible();
    await expect(body).not.toHaveText('');
    await page.keyboard.press('Space');
    await expect(body).toBeHidden();
  });
});

test('opening a summary reserves its lines and switching to reduced motion immediately completes the text', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const response = await page.goto('/ja/post/getting-started');
  expect(await response?.text()).not.toMatch(/component-(export|url)="[^"]*(SeriesNavigation|SeriesPostList|SummaryPanel)/);
  const panel = page.locator('[data-article-summary]');
  const trigger = panel.locator('summary');
  const full = panel.locator('[data-summary-text]');
  const cursor = panel.locator('.typewriter-cursor');
  const size = () => panel.evaluate((el) => el.getBoundingClientRect().height);
  await panel.evaluate((el) => {
    el.dataset.speed = '300';
  });
  await trigger.click();
  await expect(cursor).toBeVisible();
  const typingHeight = await size();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(cursor).toHaveCount(0);
  await expect(full).not.toHaveClass(/sr-only/);
  await expect(full).toBeVisible();
  expect(Math.abs((await size()) - typingHeight)).toBeLessThan(2);
  await trigger.click();
  await expect(full).toBeHidden();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await trigger.click();
  await expect(full).toBeVisible();
  await expect(cursor).toHaveCount(0);
});
