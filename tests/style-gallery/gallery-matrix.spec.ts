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
  // Check the rendered geometry too. A missing sprite still leaves an svg
  // element of the expected size and the counter text remains visible.
  const icons = cards.first().locator('use[href^="#gallery-tile-"]');
  await expect(icons).toHaveCount(3);
  // The zoom icon replaces the numeric badge only on hover or keyboard focus.
  await cards.first().locator('[data-gallery-original]').hover();
  await expect
    .poll(() => icons.evaluateAll((nodes) => nodes.every((icon) => (icon as SVGUseElement).getBBox().width > 0)))
    .toBe(true);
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

// The gallery surface clips overflow. The document width can be correct
// while tabbing to a hidden sort button pans the entire card out of view.
for (const [view, route] of [
  ['matrix', path],
  ['preview', '/en/image-style-prompt-gallery/'],
  ['examples', '/ja/image-style-prompt-gallery/examples/'],
]) {
  test(`long tags leave ${view} filters reachable on narrow screens and in large type`, async ({ page }) => {
    const longTag = 'landscape illustration';
    await page.route('**/api/style-gallery/tags', (route) =>
      route.fulfill({ json: { version: 1, items: { [slug]: [longTag] } } }),
    );
    await page.goto(`${route}?from=2026-09-25&to=2026-12-29`);
    const toolbar = page.locator('.glass-toolbar');
    const tags = toolbar.locator('[data-gallery-tag-filter] select');
    await expect(tags).toBeEnabled();
    await expect(tags).toContainText(longTag);
    const direction = toolbar.locator('.gallery-sort button');
    await expect(direction.locator('svg')).toBeVisible();
    for (const [width, size] of [
      [1024, 16],
      [390, 15.2],
      [320, 19.76],
    ]) {
      await page.setViewportSize({ width, height: 844 });
      await page.evaluate((px) => document.documentElement.style.setProperty('font-size', `${px}px`, 'important'), size);
      await direction.focus();
      await expect(direction).toBeFocused();
      // Masonry updates the surface bounds on the next animation frame.
      const clipped = () =>
        toolbar.evaluate((bar) => {
          const surface = bar.closest('[data-gallery-selection-surface]');
          const rect = bar.getBoundingClientRect();
          return [...bar.querySelectorAll('select, button, input, .gallery-range-value'), bar, surface]
            .filter((node): node is Element => Boolean(node?.clientWidth))
            .filter((node) => {
              const box = node.getBoundingClientRect();
              if (node === surface || node === bar) return node.scrollWidth > node.clientWidth + 1 || node.scrollLeft !== 0;
              if (node.matches('.gallery-range-value') && node.scrollWidth > node.clientWidth + 1) return true;
              return box.left < rect.left - 1 || box.right > rect.right + 1;
            })
            .map((node) => (node === surface ? 'gallery surface' : node.id || node.tagName));
        });
      await expect.poll(clipped, { message: `${width}px with ${size}px base type` }).toEqual([]);
    }
    await direction.press('Enter');
    await expect.poll(() => new URL(page.url()).searchParams.get('dir')).toBe('desc');
    expect(new URL(page.url()).searchParams.get('from')).toBe('2026-09-25');
  });
}

test('pasted full-width hashtags stay on the tag index across all views', async ({ page }) => {
  const searches: string[] = [];
  await page.route(/\/api\/style-gallery\/(?:example-search|search|prompt-search-index)\b/, (route) => {
    searches.push(new URL(route.request().url()).pathname);
    return route.fulfill({ status: 503 });
  });
  await page.route('**/api/style-gallery/tags', (route) =>
    route.fulfill({ json: { version: 1, items: { [slug]: ['oil painting', '人物'], '2026-10-01-000000000001': ['人物'] } } }),
  );
  for (const route of [path, '/image-style-prompt-gallery/', '/ja/image-style-prompt-gallery/examples/']) {
    await page.goto(`${route}?q=${encodeURIComponent('＃人物　＃Ｏｉｌ Painting')}`);
    const cards = page.locator('[data-gallery-selection-id]');
    await expect(cards).toHaveCount(1);
    await expect(cards).toHaveAttribute('data-gallery-selection-id', slug);
    // Clearing the query restores the catalog in the same view.
    await page.locator('.glass-toolbar input[placeholder]').fill('');
    await expect(cards.nth(1)).toBeVisible();
  }
  expect(searches).toEqual([]);
});

test('a failed prompt index explains partial results and can retry without losing filters', async ({ page }) => {
  let attempts = 0;
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/style-gallery/prompt-search-index', async (route) => {
    attempts++;
    if (attempts === 1) return route.fulfill({ status: 503 });
    await gate;
    return route.fulfill({ json: { [slug]: '恢复全文唯一命中' } });
  });
  try {
    await page.goto(`${path}?q=000000000060&sort=id&from=2026-09-26`);
    const bar = page.locator('.glass-toolbar');
    const search = bar.locator('input');
    const cards = page.locator('[data-gallery-selection-id]');
    const message = bar.getByText('全文搜索暂时不可用', { exact: false });
    await expect(message).toBeVisible();
    await expect(cards).toHaveCount(1);
    await expect(cards).toHaveAttribute('data-gallery-selection-id', slug);
    // Keyboard retries keep the local ID match on screen until the index is ready.
    const retry = bar.getByRole('button', { name: '重试', exact: true });
    await retry.press('Enter');
    await expect(search).toHaveAttribute('aria-busy', 'true');
    await expect.poll(() => attempts).toBe(2);
    await expect(cards).toHaveCount(1);
    release();
    await expect(search).toBeFocused();
    await expect(message).toHaveCount(0);
    await expect(search).toHaveValue('000000000060');
    expect(new URL(page.url()).searchParams.get('sort')).toBe('id');
    expect(new URL(page.url()).searchParams.get('from')).toBe('2026-09-26');
    await search.fill('恢复全文唯一命中');
    await expect(cards).toHaveAttribute('data-gallery-selection-id', slug);
    expect(attempts).toBe(2);
  } finally {
    release();
  }
});

test('a late failed index does not obscure a hashtag result or claim an empty full-text result', async ({ page }) => {
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/style-gallery/prompt-search-index', async (route) => {
    await gate;
    return route.fulfill({ json: ['malformed'] });
  });
  await page.route('**/api/style-gallery/tags', (route) =>
    route.fulfill({ json: { version: 1, items: { [slug]: ['人物'] } } }),
  );
  try {
    await page.goto(`/en${path}`);
    const bar = page.locator('.glass-toolbar');
    const search = bar.locator('input');
    await search.fill('nonesuch');
    await expect(search).toHaveAttribute('aria-busy', 'true');
    await search.fill('#人物');
    await expect(search).toHaveAttribute('aria-busy', 'false');
    const response = page.waitForResponse('**/api/style-gallery/prompt-search-index');
    release();
    await response;
    await expect(page.locator('[data-gallery-selection-id]')).toHaveAttribute('data-gallery-selection-id', slug);
    await expect(bar.getByRole('button', { name: 'Retry', exact: true })).toHaveCount(0);
    await search.fill('nonesuch');
    await expect(bar.getByText(/Full-text search is unavailable/)).toBeVisible();
    await expect(page.getByText('No style prompts match the current filters.')).toHaveCount(0);
    await search.clear();
    await expect(bar.getByText(/Full-text search is unavailable/)).toHaveCount(0);
  } finally {
    release();
  }
});

test.describe('touch matrix', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test('the locate corner leaves the photo center, zoom, counters and ID usable', async ({ page }) => {
    await page.goto(`${path}?from=2026-09-26`);
    const card = page.locator('[data-gallery-selection-id]').first();
    const locate = card.getByRole('button', { name: /^查看原始位置:/ });
    await expect(locate).toBeVisible();
    for (const [width, size] of [
      [390, 15.2],
      [320, 19.76],
      [420, 19.76],
    ]) {
      await page.setViewportSize({ width, height: 844 });
      await page.evaluate((px) => document.documentElement.style.setProperty('font-size', `${px}px`, 'important'), size);
      await card.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      const checks = await locate.evaluate((button) => {
        const tile = button.closest('[data-gallery-selection-id]') as HTMLElement;
        const rect = tile.getBoundingClientRect();
        const center = (box: DOMRect) => document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        const action = button.getBoundingClientRect();
        const icon = button.querySelector('svg') as SVGElement;
        const zoom = tile.querySelector('[data-gallery-original]') as HTMLButtonElement;
        const counts = tile.querySelector('.gallery-matrix-stats') as HTMLElement;
        return {
          touchSize: action.width >= (matchMedia('(pointer: coarse)').matches ? 44 : 24),
          center: tile.querySelector('a')?.contains(center(rect)),
          locate: button.contains(center(icon.getBoundingClientRect())),
          zoom: zoom.contains(center(zoom.getBoundingClientRect())),
          aboveStats: action.bottom <= counts.getBoundingClientRect().top + 0.5,
          hashFits: tile.lastElementChild?.scrollWidth === tile.lastElementChild?.clientWidth,
        };
      });
      expect(checks).toEqual({ touchSize: true, center: true, locate: true, zoom: true, aboveStats: true, hashFits: true });
    }
    await locate.tap();
    await expect(locate).toHaveCount(0);
    await expect.poll(() => new URL(page.url()).searchParams.has('from')).toBe(false);
  });
});
