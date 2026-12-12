import { expect, type Page, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    return url.hostname === '127.0.0.1' && !url.pathname.startsWith('/api/') ? route.continue() : route.abort();
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map((error) => error.message)).toEqual([]);
});

async function openInterface(page: Page) {
  await page.locator('[data-appearance-toggle]').click();
  await page.locator('.appearance-tabs button').nth(1).click();
  return page.locator('.appearance-panel');
}

for (const [path, width, scale, columns] of [
  ['/ja/', 320, 130, 1],
  ['/en/', 390, 100, 1],
  ['/', 768, 100, 2],
  ['/en/', 993, 130, 1],
  ['/', 1440, 100, 2],
] as const) {
  test(`layouts preserve links and reserve room for metadata on ${path} at ${width}px and ${scale}%`, async ({ page }) => {
    await page.setViewportSize({ width, height: 820 });
    await page.addInitScript(
      (fontSize) =>
        localStorage.setItem(
          'appearance-reading',
          JSON.stringify({
            fontSize,
            scaleVersion: 2,
            density: 'compact',
            corners: 'soft',
          }),
        ),
      scale,
    );
    await page.goto(path);
    const panel = await openInterface(page);
    const root = page.locator('html');
    const list = page.locator('[data-post-list]').first();
    const articles = list.locator('.post-item-card');
    const first = articles.first();
    const links = () => list.locator('a').evaluateAll((nodes) => nodes.map((el) => el.getAttribute('href')));
    const initial = await links();
    expect(initial.length).toBeGreaterThan(2);
    await expect(panel.locator('[data-card-layout="theme"]')).toHaveAttribute('aria-pressed', 'true');
    // Exercise the two-badge case even in a production build that omits drafts.
    await first.locator('.post-title').evaluate((el) => {
      for (const width of [78, 67]) {
        const badge = document.createElement('span');
        badge.style.cssText = `flex: none; width: ${width}px; height: 22px`;
        el.append(badge);
      }
    });
    await first.locator('h2').evaluate((el) => {
      el.textContent = 'variable-length-title'.repeat(9);
    });
    for (const layout of ['album', 'compact', 'text', 'theme']) {
      const choice = panel.locator(`[data-card-layout="${layout}"]`);
      await choice.click();
      await expect(root).toHaveAttribute('data-reading-cards', layout);
      await expect(root).toHaveAttribute('data-reading-font-size', String(scale));
      await expect(root).toHaveAttribute('data-reading-corners', 'soft');
      await expect(choice).toHaveAttribute('aria-pressed', 'true');
      await expect(first.locator('.post-cover')).toBeVisible({ visible: layout !== 'text' });
      await expect(first.locator('.post-title a')).toBeVisible();
      expect(await links()).toEqual(initial);
      const grouping = await articles.evaluateAll((items) => items.map((item) => Math.round(item.getBoundingClientRect().top)));
      expect(grouping.filter((top) => top === grouping[0])).toHaveLength(layout === 'album' ? columns : 1);
      const faults = await page.locator('[data-post-list] .post-item-card').evaluateAll((items) => {
        const faulty: string[] = [];
        for (const [index, item] of items.entries()) {
          const title = item.querySelector('h2');
          const action = item.querySelector('.post-more')?.getBoundingClientRect();
          const cover = item.querySelector('.post-cover')?.getBoundingClientRect();
          if (!title || !action || !cover) throw new Error('Expected a full post card');
          if (title.clientWidth < 64 || title.scrollWidth > title.clientWidth + 1) faulty.push(`title ${index}`);
          if (action.right > innerWidth || action.left < 0) faulty.push(`action ${index}`);
          const overlaps = (r: DOMRect, b: DOMRect) =>
            Math.min(r.right, b.right) > Math.max(r.left, b.left) + 1 &&
            Math.min(r.bottom, b.bottom) > Math.max(r.top, b.top) + 1;
          for (const node of item.querySelectorAll('.post-title, .post-meta, .post-description, .post-tags')) {
            const box = node.getBoundingClientRect();
            if (overlaps(box, action) || overlaps(box, cover)) faulty.push(node.classList[0] + index);
          }
        }
        return faulty;
      });
      expect(faults, layout).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
    }
  });
}

test('text mode skips lazy covers, survives navigation and leaves simple weekly lists intact', async ({ page }) => {
  const covers = new Set<string>();
  page.on('request', (request) => {
    if (request.url().includes('/img/cover/')) covers.add(request.url());
  });
  await page.goto('/');
  const panel = await openInterface(page);
  await panel.locator('[data-card-layout="text"]').click();
  // Featured categories reuse the default image pool and stay illustrated.
  const categoryImages = await page
    .locator('.flip-card img')
    .evaluateAll((nodes) => nodes.map((img) => (img as HTMLImageElement).src));
  covers.clear();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-reading-cards', 'text');
  const first = page.locator('.post-item-card').first();
  await expect(first.locator('.post-cover')).toBeHidden();
  await first.scrollIntoViewIfNeeded();
  const article = first.locator('.post-title a');
  await article.click();
  await expect(page.locator('article.prose')).toBeVisible();
  await page.goBack();
  await expect(article).toBeVisible();
  await expect(first.locator('.post-cover')).toBeHidden();
  expect([...covers].filter((src) => !categoryImages.includes(src))).toEqual([]);
  await page.goto('/weekly');
  await expect(page.locator('.post-item-card').first()).toBeVisible();
  await expect(page.locator('[data-post-list]')).toHaveCount(0);
});

for (const width of [390, 1440]) {
  test(`layout changes keep the current title in view at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 760 });
    await page.goto('/');
    const panel = await openInterface(page);
    const title = page.locator('[data-post-list]').last().locator('.post-title').nth(2);
    await page.evaluate(() => document.fonts.ready);
    const top = () => title.evaluate((el) => el.getBoundingClientRect().top);
    await title.evaluate((el) => window.scrollBy({ top: el.getBoundingClientRect().top - 120, behavior: 'instant' }));
    const origin = await top();
    for (const layout of ['text', 'compact', 'album', 'theme']) {
      await panel.locator(`[data-card-layout="${layout}"]`).click();
      await expect(page.locator('html')).toHaveAttribute('data-reading-cards', layout);
      await expect.poll(async () => Math.abs((await top()) - origin), { message: layout }).toBeLessThan(4);
    }
  });
}
