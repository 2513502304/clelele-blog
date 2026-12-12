import { expect, type Page, test } from '@playwright/test';

const imageChunk = /\/ImageLightbox\./;
const viewerChunk = /\/(ImageLightbox|CodeBlockFullscreen|DiagramFullscreen)\./;

test.beforeEach(async ({ page }) => {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    return url.hostname === '127.0.0.1' && !url.pathname.startsWith('/api/') ? route.continue() : route.abort();
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

async function openPhoto(page: Page) {
  await page.evaluate(() => {
    const src = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="50"/>')}`;
    const image = { src, alt: 'Local test photo' };
    window.dispatchEvent(new CustomEvent('open-image-lightbox', { detail: { ...image, images: [image], currentIndex: 0 } }));
  });
}

function trackViewers(page: Page) {
  const requests: string[] = [];
  page.on('request', (request) => {
    const match = new URL(request.url()).pathname.match(viewerChunk);
    if (request.resourceType() === 'script' && match) requests.push(match[1]);
  });
  return requests;
}

const overflow = (page: Page) => page.evaluate(() => document.body.style.overflow);

test('the home page waits for a viewer request and keeps the first event before hydration', async ({ page }) => {
  const requests = trackViewers(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(imageChunk, async (route) => {
    if (route.request().resourceType() === 'script') await held;
    await route.continue();
  });
  try {
    await page.goto('/en/', { waitUntil: 'domcontentloaded' });
    await page.locator('[data-appearance-toggle]').waitFor();
    expect(requests).toEqual([]);
    await openPhoto(page);
    await expect.poll(() => overflow(page)).toBe('hidden');
  } finally {
    release();
  }
  await expect(page.locator('[data-image-lightbox]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect.poll(() => overflow(page)).toBe('');
  await openPhoto(page);
  await expect(page.locator('[data-image-lightbox]')).toBeVisible();
  expect(requests).toEqual(['ImageLightbox']);
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-image-lightbox]')).toHaveCount(0);

  await page.evaluate(() => {
    const detail = { code: '42', codeHTML: '42', language: 'text', preClassName: '', codeClassName: '', preStyle: '' };
    window.dispatchEvent(new CustomEvent('open-code-fullscreen', { detail }));
  });
  await expect(page.getByRole('dialog', { name: 'Full screen' })).toContainText('42');
  expect(requests).toEqual(['ImageLightbox', 'CodeBlockFullscreen']);
  await page.keyboard.press('Escape');
  await expect.poll(() => overflow(page)).toBe('');
  expect(await page.pageErrors()).toEqual([]);
});

test('Escape cancels a slow image viewer and a late response cannot displace search', async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(imageChunk, async (route) => {
    if (route.request().resourceType() === 'script') await held;
    await route.continue();
  });
  await page.goto('/');
  const loaded = page.waitForResponse(
    (response) => imageChunk.test(response.url()) && response.request().resourceType() === 'script',
  );
  try {
    await openPhoto(page);
    const dialog = page.getByRole('dialog', { name: '加载中...' });
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => overflow(page)).toBe('');
    await page.locator('#site-header [data-search-trigger]').click();
  } finally {
    release();
  }
  await loaded;
  await expect(page.getByRole('searchbox')).toBeVisible();
  await expect(page.locator('[data-image-lightbox]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await openPhoto(page);
  await expect(page.locator('[data-image-lightbox]')).toBeVisible();
  expect(await page.pageErrors()).toEqual([]);
});

test('a failed viewer import unlocks scrolling and explains how to recover', async ({ page }) => {
  await page.route(imageChunk, (route) => (route.request().resourceType() === 'script' ? route.abort() : route.continue()));
  await page.route(/\/sonner\./, (route) => route.abort());
  await page.goto('/ja/');
  await openPhoto(page);
  await expect(page.getByRole('alert').filter({ hasText: 'ビューアーを開けませんでした。' })).toBeVisible();
  await expect.poll(() => overflow(page)).toBe('');
  await page.locator('#site-header [data-search-trigger]').click();
  await expect(page.getByRole('dialog', { name: 'このサイトを検索' })).toBeVisible();
});

test('a warm article can cancel or finish its first image during the idle preload', async ({ page }) => {
  const requests = trackViewers(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(imageChunk, async (route) => {
    if (route.request().resourceType() === 'script') await held;
    await route.continue();
  });
  const image = page.locator('.custom-content img.markdown-image[alt="示例图片"]');
  const pending = page.getByRole('dialog', { name: '加载中...' });
  try {
    await page.goto('/post/markdown-features', { waitUntil: 'domcontentloaded' });
    await expect.poll(() => requests.slice().sort()).toEqual(['CodeBlockFullscreen', 'DiagramFullscreen', 'ImageLightbox']);
    await expect(page.locator('#media-viewers astro-island[ssr]')).toHaveCount(3);
    await image.scrollIntoViewIfNeeded();
    await expect(image).toHaveClass(/loaded/);
    await image.click();
    await pending.getByRole('button').click();
    await expect.poll(() => overflow(page)).toBe('');
    await image.click();
    await expect(pending).toBeVisible();
  } finally {
    release();
  }
  await expect(page.locator('[data-image-lightbox]')).toBeVisible();
  await expect(pending).toBeHidden();
  await page.keyboard.press('Escape');
  await expect.poll(() => overflow(page)).toBe('');
  expect(await page.pageErrors()).toEqual([]);
});

test('navigating during a slow import releases the page and ignores a late failure', async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(imageChunk, async (route) => {
    await held;
    await route.abort();
  });
  await page.goto('/en/');
  const failed = page.waitForEvent('requestfailed', (request) => imageChunk.test(request.url()));
  try {
    await openPhoto(page);
    const pending = page.locator('#pending-viewer');
    await expect(pending).toBeVisible();
    await page.evaluate(() => document.dispatchEvent(new Event('astro:before-preparation')));
    await expect(pending).toBeHidden();
    await expect.poll(() => overflow(page)).toBe('');
  } finally {
    release();
  }
  await failed;
  await page.locator('#site-header [data-search-trigger]').click();
  await expect(page.getByRole('searchbox')).toBeVisible();
  await expect(page.locator('#media-viewers [role="alert"]')).toBeHidden();
});

test('a failed idle load stays quiet until the reader opens the affected viewer', async ({ page }) => {
  const failed = page.waitForEvent('requestfailed', (request) => imageChunk.test(request.url()));
  await page.route(imageChunk, (route) => route.abort());
  await page.goto('/post/markdown-features');
  await failed;
  const alert = page.locator('#media-viewers [role="alert"]');
  await expect(alert).toBeHidden();
  await expect.poll(() => overflow(page)).toBe('');
  const image = page.locator('.custom-content img.markdown-image[alt="示例图片"]');
  await image.scrollIntoViewIfNeeded();
  await expect(image).toHaveClass(/loaded/);
  await image.click();
  await expect(alert).toBeVisible();
  await expect.poll(() => overflow(page)).toBe('');
  const code = page.locator('.code-block-wrapper').first();
  await code.getByRole('button', { name: '全屏查看' }).last().click();
  await expect(page.getByRole('dialog', { name: '全屏查看' })).toBeVisible();
  await expect(alert).toBeHidden();
});

test('a viewer opened while Astro prepares the next page stays with the old article', async ({ page }) => {
  await page.goto('/en/post/getting-started');
  // Start from a settled article and open during real Astro preparation.
  await expect(page.locator('main .sidebar-identity-copy')).toHaveAttribute('aria-busy', 'false');
  await page.evaluate(() => {
    document.addEventListener(
      'astro:before-preparation',
      () => {
        const image = { src: '/favicon.ico', alt: 'Leaving article' };
        window.dispatchEvent(
          new CustomEvent('open-image-lightbox', { detail: { ...image, images: [image], currentIndex: 0 } }),
        );
        Reflect.set(window, 'viewerOpenedDuringNavigation', document.body.style.overflow);
      },
      { once: true },
    );
  });
  const logo = page.locator('#site-header a:visible').filter({ has: page.locator('img') });
  await logo.click();
  await expect(page).toHaveURL(/\/en\/?$/);
  await expect(page.locator('#media-viewers')).not.toHaveAttribute('data-preload');
  expect(await page.evaluate(() => Reflect.get(window, 'viewerOpenedDuringNavigation'))).toBe('hidden');
  await expect(page.locator('[data-image-lightbox]')).toHaveCount(0);
  await expect(page.locator('html')).toHaveAttribute('data-background-paused', 'false');
  await openPhoto(page);
  await expect(page.locator('[data-image-lightbox]')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect.poll(() => overflow(page)).toBe('');
  expect(await page.pageErrors()).toEqual([]);
});
