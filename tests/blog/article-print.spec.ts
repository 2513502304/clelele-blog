import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    return url.hostname === '127.0.0.1' && !url.pathname.startsWith('/api/') ? route.continue() : route.abort();
  });
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
});

for (const path of ['/post/astro-koharu-guide', '/en/post/getting-started', '/ja/post/getting-started']) {
  test(`a printed article has a readable title, source and code on ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 680, height: 950 });
    await page.goto(`${path}?utm_source=print-test`);
    const code = page.locator('article.prose pre.astro-code code').first();
    const imprint = page.locator('.article-imprint');
    const heading = page.locator('.site-banner h1');
    const tools = page.locator('.code-block-wrapper-toolbar-mount button').first();
    await expect(tools).toBeVisible();
    await expect(imprint).toBeHidden();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await page.evaluate(() => {
      const root = document.documentElement;
      root.toggleAttribute('data-scene-text-hidden', true);
      root.style.setProperty('--scene-text-opacity', '0');
      root.style.setProperty('--reading-size', '130%');
      root.dataset.readingSheet = 'paper';
      root.dataset.readingMeasure = 'narrow';
    });
    await expect(heading).toBeHidden();
    await code.evaluate((block) => block.append(document.createTextNode(`\n${'long_token_'.repeat(40)}`)));
    await page.emulateMedia({ media: 'print' });
    await expect(imprint).toBeVisible();
    await expect(heading).toBeVisible();
    await expect(page.locator('.site-banner .banner-copy')).toHaveCSS('opacity', '1');
    await expect(page.locator('.site-banner .banner-copy p')).toBeVisible();
    await expect(page.locator('#site-header')).toBeHidden();
    await expect(page.locator('footer').first()).toBeHidden();
    await expect(tools).toBeHidden();
    await expect(code).toBeVisible();
    const source = new URL((await imprint.getAttribute('href')) ?? '');
    expect(source.pathname.replace(/\/$/, '')).toBe(path);
    expect(source.search).toBe('');
    await expect(imprint).toContainText(source.href);
    const results = await code.evaluate((block) => {
      const article = block.closest('article') as HTMLElement;
      return {
        clipping: block.scrollWidth - block.clientWidth,
        overflow: article.scrollWidth - article.clientWidth,
        ink: getComputedStyle(block).color,
        heading: document.querySelector('article h2')?.getBoundingClientRect().top,
      };
    });
    expect(results.clipping).toBeLessThan(2);
    expect(results.overflow).toBeLessThan(2);
    expect(results.ink).toMatch(/^rgb\(\d{1,2}, \d{1,2}, \d{1,2}\)$/);
    expect(results.heading).toBeLessThan(620);
    await page.emulateMedia({ media: 'screen' });
    await expect(imprint).toBeHidden();
    await expect(heading).toBeHidden();
    await expect(tools).toBeVisible();
    await expect(page.locator('#site-header')).toBeVisible();
    expect(await page.pageErrors()).toEqual([]);
  });
}

test('a pending embed prints a working reference instead of the loading message', async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/\/TweetEmbed\./, async (route) => {
    // The production chunk has a matching CSS file needed to switch media.
    if (route.request().resourceType() === 'script') await held;
    await route.continue();
  });
  try {
    await page.goto('/post/markdown-features', { waitUntil: 'domcontentloaded' });
    const tweet = page.locator('[data-tweet-embed]').first();
    await expect(tweet.locator('output')).toBeVisible();
    await expect(tweet.getByRole('link')).toHaveCount(0);
    await page.emulateMedia({ media: 'print' });
    await expect(tweet.locator('output')).toBeHidden();
    await expect(tweet.getByRole('link')).toHaveAttribute('href', 'https://x.com/i/status/1997059920936775706');
  } finally {
    release();
  }
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('printing preserves an expanded summary and leaves the homepage alone', async ({ page }) => {
    await page.goto('/en/post/getting-started');
    const summary = page.locator('[data-article-summary]');
    await summary.locator('summary').click();
    await page.emulateMedia({ media: 'print' });
    await expect(summary.locator('p')).toBeVisible();
    await expect(page.locator('.article-imprint')).toBeVisible();
    await expect(page.locator('article.prose pre').first()).toBeVisible();
    await page.goto('/en/');
    await expect(page.locator('.article-imprint')).toHaveCount(0);
    await expect(page.locator('#site-header')).toBeVisible();
  });

  test('standalone social references remain usable without the embed renderer', async ({ page }) => {
    await page.goto('/post/markdown-features');
    const tweet = page.locator('[data-tweet-embed]').first().getByRole('link');
    const href = 'https://x.com/i/status/1997059920936775706';
    await expect(tweet).toHaveAttribute('href', href);
    await expect(tweet).toHaveText(href);
    await page.emulateMedia({ media: 'print' });
    await expect(tweet).toBeVisible();
    const preview = page.locator('.link-preview-block > a').first();
    await expect(preview).toBeVisible();
    await expect(preview.locator(':scope > div')).toBeHidden();
    await expect(preview).toHaveAttribute('href', /^https:\/\//);
    expect(await preview.evaluate((link) => getComputedStyle(link, '::after').content)).not.toBe('none');
  });
});
