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
