import { expect, type Page, test } from '@playwright/test';

const cover = {
  contentType: 'image/svg+xml',
  body: '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="100%" height="100%" fill="teal"/></svg>',
};

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== '127.0.0.1') return route.abort();
    if (url.pathname.startsWith('/api/site-assets/')) return route.fulfill(cover);
    return url.pathname.startsWith('/api/') ? route.abort() : route.continue();
  });
});

test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map((error) => error.message)).toEqual([]);
});

async function checkClearance(page: Page) {
  await expect(page.locator('[data-appearance-toggle]')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const bounds = await page.locator('.site-banner').evaluate((banner) => {
    const header = document.querySelector('#site-header')?.getBoundingClientRect();
    const art = banner.querySelector('.banner-image')?.getBoundingClientRect();
    const frame = banner.getBoundingClientRect();
    const title = banner.querySelector('h1')?.getBoundingClientRect();
    const copy = banner.querySelector('.banner-copy')?.getBoundingClientRect();
    const palette = document.querySelector('[data-appearance-toggle]')?.getBoundingClientRect();
    if (!header || !art || !title || !copy || !palette) throw new Error('Missing cover or navigation');
    return {
      above: title.top - header.bottom,
      below: frame.bottom - copy.bottom,
      tools: palette.top - header.bottom,
      width: art.width - frame.width,
      height: art.height - frame.height,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
  expect(bounds.above).toBeGreaterThanOrEqual(4);
  expect(bounds.below).toBeGreaterThanOrEqual(40);
  expect(bounds.tools).toBeGreaterThanOrEqual(0);
  expect(Math.abs(bounds.width)).toBeLessThan(1);
  expect(Math.abs(bounds.height)).toBeLessThan(1);
  expect(bounds.overflow).toBeLessThanOrEqual(0);
}

for (const [path, width, height, fontSize, textSize] of [
  ['/post/note/shoka-features/', 320, 568, 130, 140],
  ['/en/post/getting-started/', 568, 320, 100, 100],
  ['/ja/post/getting-started/', 736, 360, 130, 140],
  ['/weekly/', 568, 320, 130, 140],
] as const) {
  test(`a short cover clears the header and keeps links reachable on ${path} at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(
      ({ fontSize, textSize }) => {
        if (window !== window.top) return;
        localStorage.setItem('appearance-reading', JSON.stringify({ fontSize, scaleVersion: 2 }));
        localStorage.setItem('appearance-scenery', JSON.stringify({ textSize }));
      },
      { fontSize, textSize },
    );
    await page.goto(path, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.site-banner .banner-image')).toHaveJSProperty('naturalWidth', 1200);
    await checkClearance(page);
    // A visibility assertion alone misses a floating button covering the copy action.
    const controls = page.locator('.site-banner :is(copy-page-link button, .banner-copy a:visible)');
    expect(await controls.count()).toBeGreaterThan(0);
    for (const control of await controls.all()) await control.click({ trial: true, timeout: 5000 });
  });
}

test('a roomy screen keeps both original crops and the optical center of the article heading', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 864 });
  for (const [path, fraction, lift] of [
    ['/en/post/getting-started/', 0.6, 0.08],
    ['/weekly/', 0.7, null],
  ] as const) {
    await page.goto(path);
    await checkClearance(page);
    const { height, center, offset } = await page.locator('.site-banner').evaluate((banner, lift) => {
      const copy = banner.querySelector('.banner-copy')?.getBoundingClientRect();
      if (!copy) throw new Error('Missing banner copy');
      return {
        height: banner.getBoundingClientRect().height,
        center: copy.top + copy.bottom,
        offset:
          lift === null ? 1.5 * Number.parseFloat(getComputedStyle(document.documentElement).fontSize) : lift * innerHeight,
      };
    }, lift);
    expect(Math.abs(height - 864 * fraction)).toBeLessThan(1);
    expect(Math.abs(center - (height - offset))).toBeLessThan(1);
  }
});
