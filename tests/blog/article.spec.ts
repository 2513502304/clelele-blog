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

test('common articles skip the tweet renderer and unavailable embeds retain a link to the original', async ({ page }) => {
  const modules: string[] = [];
  await page.route(/\/TweetEmbed[.]/, (route) => {
    if (route.request().resourceType() !== 'script') return route.continue();
    modules.push(route.request().url());
    return route.abort();
  });
  await page.goto('/en/post/getting-started');
  await expect(page.locator('.code-block-wrapper').first()).toBeVisible();
  expect(modules).toHaveLength(0);
  await page.goto('/post/markdown-features');
  const link = page.locator('[data-tweet-embed] a').first();
  await expect(link).toHaveText('在 X 上查看原帖');
  await expect(link).toHaveAttribute('href', 'https://x.com/i/status/1997059920936775706');
  expect(modules.length).toBeGreaterThan(0);
});

test('a spoiler toggles once per tap or key even after in-place content refresh', async ({ page }) => {
  await page.goto('/post/markdown-features');
  const spoiler = page.locator('.spoiler.blur').first();
  await expect(spoiler).toHaveAttribute('aria-pressed', 'false');
  await spoiler.click();
  await expect(spoiler).toHaveClass(/revealed/);
  await page.evaluate(() => document.dispatchEvent(new Event('content:decrypted')));
  await spoiler.focus();
  await page.keyboard.press('Space');
  await expect(spoiler).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Enter');
  await expect(spoiler).toHaveClass(/revealed/);
});

test('code tools stay visible offline, announce clipboard failures and copy the original source', async ({ page }) => {
  const icons: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).hostname.includes('iconify')) icons.push(request.url());
  });
  await page.addInitScript(() => {
    let denied = true;
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        async writeText(text: string) {
          if (denied) {
            denied = false;
            throw new DOMException('Denied', 'NotAllowedError');
          }
          Reflect.set(window, 'copiedText', text);
        },
      },
    });
  });
  await page.setViewportSize({ width: 390, height: 740 });
  await page.goto('/en/post/getting-started');
  const block = page.locator('.code-block-wrapper').first();
  const full = block.getByRole('button', { name: 'Full screen' });
  const copy = block.getByRole('button', { name: 'Copy' });
  await expect(full).toHaveCount(2);
  await expect(full.first().locator('svg')).toBeAttached();
  await expect(full.last().locator('svg')).toBeVisible();
  await expect(copy.locator('svg')).toBeVisible();
  const source = await block.locator('pre code').textContent();
  expect(source?.length).toBeGreaterThan(0);
  await copy.focus();
  await page.keyboard.press('Enter');
  await expect(block.getByRole('status')).toContainText('Copy failed');
  await expect(block.getByRole('status')).toBeInViewport();
  await page.keyboard.press('Space');
  await expect(block.getByRole('status')).toHaveText('Copied');
  expect(await page.evaluate(() => Reflect.get(window, 'copiedText'))).toBe(source);
  await full.first().focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Full screen' });
  await expect(dialog.locator('pre code')).toHaveText(source ?? '');
  const close = dialog.getByRole('button', { name: 'Close' });
  await expect(close.locator('svg')).toBeVisible();
  await expect
    .poll(async () => {
      const target = await close.boundingBox();
      return Math.min(target?.width ?? 0, target?.height ?? 0);
    })
    .toBeGreaterThanOrEqual(24);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(full.first()).toBeFocused();
  expect(icons).toEqual([]);
});
