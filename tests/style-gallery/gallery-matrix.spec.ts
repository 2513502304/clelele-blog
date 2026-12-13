import { expect, test } from '@playwright/test';

test.skip(process.env.GALLERY_SCROLL_FIXTURE !== '1', 'Requires the opt-in long catalog');

const path = '/image-style-prompt-gallery/index/';
const slug = '2026-10-01-000000000060';
const source = '/api/style-gallery/image/source/000000000060.webp';

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/*', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname.startsWith('/api/live2d')) return route.abort();
    if (url.pathname === '/api/style-gallery/tags') return route.fulfill({ json: { version: 1, items: {} } });
    if (url.pathname === '/api/style-gallery/images') return route.fulfill({ json: { images: {}, expiresAt: null } });
    if (request.resourceType() === 'image' || url.pathname === source) {
      return route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="960"><rect width="100%" height="100%"/></svg>',
      });
    }
    return route.continue();
  });
});

test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map((error) => error.message)).toEqual([]);
});

test('matrix omits excerpts and can find and copy a source beyond the mounted tiles', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text: string) => {
          document.body.dataset.copied = text;
        },
      },
    });
  });
  let searches = 0;
  const prompts: string[] = [];
  await page.route('**/api/style-gallery/prompt-search-index', (route) => {
    searches++;
    return route.fulfill({ json: { [slug]: '水彩 唯一命中' } });
  });
  await page.route('**/api/style-gallery/prompts/**', (route) => {
    const url = new URL(route.request().url());
    prompts.push(url.pathname + url.search);
    return route.fulfill({ json: { prompts: [{ prompt: '完整的水彩模板' }] } });
  });

  const response = await page.goto(path);
  expect(response?.ok()).toBe(true);
  const html = await response?.text();
  expect(html?.includes('来源模板用于测试。')).toBe(false);
  const matrix = page.locator('astro-island[component-url*="StyleGalleryImageIndex"]');
  await expect(matrix).not.toHaveAttribute('ssr');
  const cards = matrix.locator('[data-gallery-selection-id]');
  await expect(cards).toHaveCount(72);
  await expect(matrix.locator(`[data-gallery-selection-id="${slug}"]`)).toHaveCount(0);
  expect(searches).toBe(0);
  await matrix.locator('input[aria-busy]').fill('唯一命中');
  await expect(cards).toHaveCount(1);
  await expect(cards).toHaveAttribute('data-gallery-selection-id', slug);
  await expect(cards.locator('a')).toHaveAttribute('href', `/image-style-prompt-gallery/${slug}`);
  expect(searches).toBe(1);
  // The progress loader may use a blob URL. Check the requested source
  // and its decoded image independently of the transport.
  const full = page.waitForResponse((response) => new URL(response.url()).pathname === source);
  await cards.locator('[data-gallery-original]').click();
  expect((await full).ok()).toBe(true);
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByAltText('生成图片提示词测试')).toHaveJSProperty('naturalWidth', 640);
  await expect(dialog.getByRole('link', { name: '下载图片' })).toHaveAttribute('href', `${source}?download=1`);
  expect(prompts).toEqual([]);
  await page.getByRole('button', { name: '复制 Prompt 模板', exact: true }).click();
  await expect(page.locator('body')).toHaveAttribute('data-copied', '完整的水彩模板');
  expect(prompts).toEqual([`/api/style-gallery/prompts/${slug}?v=${'a'.repeat(64)}`]);
});

test('default matrix order survives reversal and the calendar only enables days in the catalog', async ({ page }) => {
  await page.goto(path);
  const cards = page.locator('[data-gallery-selection-id]');
  const first = '2026-10-01-000000000001';
  const total = Number(process.env.GALLERY_SCROLL_ITEM_COUNT) || 192;
  const last = `2026-10-01-${total.toString(16).padStart(12, '0')}`;
  await expect(cards.first()).toHaveAttribute('data-gallery-selection-id', first);
  await expect(page.locator('astro-island[component-url*="StyleGalleryImageIndex"]')).not.toHaveAttribute('ssr');
  await page.getByRole('button', { name: '顺序', exact: true }).click();
  await expect(cards.first()).toHaveAttribute('data-gallery-selection-id', last);
  await page.getByRole('button', { name: '逆序', exact: true }).click();
  await expect(cards.first()).toHaveAttribute('data-gallery-selection-id', first);

  // The fixture slug has an October prefix but its import timestamp is in September.
  await page.goto(`${path}?from=2026-09-26&to=2026-09-26`);
  await expect(page.getByRole('button', { name: /^查看原始位置:/ }).first()).toBeVisible();
  await page.getByRole('button', { name: /^按日期筛选:/ }).click();
  await expect(page.getByRole('button', { name: /2026年9月26日/ })).toBeEnabled();
  await expect(page.getByRole('button', { name: /2026年9月25日/ })).toBeDisabled();
});
