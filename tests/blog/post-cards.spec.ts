import { expect, test } from '@playwright/test';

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

test('native tag rows react to late content, reflow and navigation without a React island per row', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const response = await page.goto('/en/');
  expect(await response?.text()).not.toContain('component-export="ScrollableRow"');
  const card = page.locator('.post-item-card').first();
  const row = card.locator('.scrollable-row').filter({ has: page.locator('a[href*="/tags/"]') });
  const left = row.getByRole('button', { name: 'Scroll left', exact: true });
  const right = row.getByRole('button', { name: 'Scroll right', exact: true });
  const position = () => row.locator('.row-viewport').evaluate((el) => el.scrollLeft);

  for (let i = 0; i < 2; i++) {
    await expect(row).toBeVisible();
    await expect(right).toBeHidden();
    await row.locator('.row-content').evaluate((el) => {
      const item = document.createElement('span');
      item.style.cssText = 'display:block;width:900px';
      el.append(item);
    });
    await expect(left).toBeDisabled();
    await expect(right).toBeEnabled();
    await right.focus();
    await page.keyboard.press('Enter');
    await expect.poll(position).toBeGreaterThan(1);
    await expect(left).toBeEnabled();
    await left.click();
    await expect.poll(position).toBeLessThan(1);
    await expect(left).toBeDisabled();

    // A row slightly wider than the reduced viewport still fits when both buttons are removed.
    await row.evaluate((el) => {
      const change = el.querySelector<HTMLElement>('.row-content > span');
      const content = change?.parentElement;
      if (!change || !content) throw new Error('Missing tag sample');
      change.style.width = `${change.offsetWidth - content.scrollWidth + el.clientWidth - 2}px`;
    });
    await expect(right).toBeHidden();
    if (i === 0) {
      await card.locator('a:has(h2)').click();
      await expect(page).toHaveURL(/\/en\/post\//);
      // The URL is updated before the article replaces the list during an Astro swap.
      await expect(page.locator('article.prose')).toBeVisible();
      await expect(page.locator('[data-appearance-toggle]')).toBeVisible();
      await page.goBack();
      await expect(page).toHaveURL(/\/en\/$/);
    }
  }
});

test('without JavaScript article and tag links remain available in native scrollers', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ baseURL, javaScriptEnabled: false, viewport: { width: 320, height: 680 } });
  try {
    await page.route('**/*', (route) =>
      new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort(),
    );
    await page.goto('/ja/');
    const card = page.locator('.post-item-card').first();
    await expect(card.locator('a:has(h2)')).toHaveAttribute('href', /post\//);
    await expect(card.locator('a[href*="/tags/"]').first()).toBeVisible();
    await expect(card.locator('.row-viewport').first()).toHaveCSS('overflow-x', 'auto');
    await expect(card.locator('.scrollable-row button[data-step]:visible')).toHaveCount(0);
  } finally {
    await page.close();
  }
});

for (const [path, width, scale, label] of [
  ['/ja/', 320, 100, '詳細を読む'],
  ['/en/', 320, 130, 'Read more'],
  ['/en/', 993, 130, 'Read more'],
  ['/', 1440, 100, '阅读全文'],
  ['/weekly', 320, 130, '阅读全文'],
] as const) {
  test(`post links and metadata have separate space on ${path} at ${width}px and ${scale}%`, async ({ page }) => {
    await page.setViewportSize({ width, height: 830 });
    await page.addInitScript(
      (size) => localStorage.setItem('appearance-reading', JSON.stringify({ scaleVersion: 2, fontSize: size })),
      scale,
    );
    await page.goto(path);
    const cards = page.locator('.post-item-card');
    await expect(cards.first()).toBeVisible();
    const first = cards.first();
    const title = await first.locator('h2').innerText();
    await expect(first.locator('a:has(h2)')).toHaveAccessibleName(title);
    await expect(first.locator('a.post-more')).toHaveAccessibleName(`${label} · ${title}`);
    const cover = first.locator('a.post-cover');
    if (path === '/weekly') await expect(cover).toHaveCount(0);
    else await expect(cover).toHaveAccessibleName(title);
    await expect(page.locator('.post-item-card a button, .post-item-card button[title]')).toHaveCount(0);
    // Model a long, unbroken article title and a late-loading view counter.
    await first.locator('h2').evaluate((h) => {
      h.textContent = 'markdown-without-spaces'.repeat(7);
    });
    await first.locator('.post-meta .row-content').evaluate((el) => el.append('8'.repeat(100)));
    await expect(first.locator('.post-meta .scrollable-row')).toHaveAttribute('data-overflow', '');
    const faults = await cards.evaluateAll((nodes) => {
      const failures: string[] = [];
      for (const [i, card] of nodes.entries()) {
        const action = card.querySelector('.post-more');
        const title = card.querySelector('h2');
        if (!action || !title) throw new Error('Missing title or action');
        const box = action.getBoundingClientRect();
        if (box.left < 0 || box.right > innerWidth) failures.push(`action ${i}`);
        if (title.scrollWidth > title.clientWidth + 1) failures.push(`title ${i}`);
        for (const row of card.querySelectorAll('.scrollable-row')) {
          const r = row.getBoundingClientRect();
          if (r.top < box.bottom && r.bottom > box.top && r.left < box.right && r.right > box.left)
            failures.push(`overlap ${i}`);
          const viewport = row.querySelector('.row-viewport');
          if (!viewport || viewport.clientWidth < 50) failures.push(`rail ${i}`);
        }
      }
      return failures;
    });
    expect(faults).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
}
