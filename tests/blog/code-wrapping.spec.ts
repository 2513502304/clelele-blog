import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    return url.hostname === '127.0.0.1' && !url.pathname.startsWith('/api/') ? route.continue() : route.abort();
  });
});

test.afterEach(async ({ page }) => {
  expect(await page.pageErrors()).toEqual([]);
});

test('readers can wrap code on phones without changing the displayed or copied source', async ({ page }) => {
  await page.addInitScript(() => {
    if (window !== window.top) return;
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (text: string) => Reflect.set(window, 'copiedCode', text) },
    });
  });
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/post/astro-koharu-guide', { waitUntil: 'domcontentloaded' });
  const block = page.locator('.code-block-wrapper').filter({ hasText: 'sentence-transformers/all-MiniLM' }).first();
  const code = block.locator('pre > code');
  const overflow = () => code.evaluate((el) => el.scrollWidth - el.clientWidth);
  const source = await code.textContent();
  expect(await overflow()).toBeGreaterThan(100);
  const panel = page.locator('.appearance-panel');
  await page.locator('[data-appearance-toggle]').click();
  await panel.getByRole('button', { name: '阅读与界面', exact: true }).click();
  const setting = panel.getByLabel('代码长行', { exact: true });
  await expect(setting).toHaveValue('scroll');
  await setting.selectOption('mobile');
  await panel.locator('[data-reading-preset="large"]').click();
  await expect(setting).toHaveValue('mobile');
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect.poll(overflow).toBeLessThanOrEqual(1);
  await block.getByRole('button', { name: '全屏查看' }).last().click();
  const dialog = page.getByRole('dialog', { name: '全屏查看' });
  const wrap = dialog.getByRole('button', { name: '自动换行' });
  await expect(wrap).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog.locator('pre code')).toHaveCSS('white-space', 'pre-wrap');
  const start = () => dialog.locator('pre').evaluate((el) => el.getBoundingClientRect().top);
  const beforeCopy = await start();
  await dialog.getByRole('button', { name: '复制', exact: true }).click();
  await expect.poll(() => page.evaluate(() => Reflect.get(window, 'copiedCode'))).toBe(source);
  await expect(dialog.locator('output')).not.toBeEmpty();
  expect(await start()).toEqual(beforeCopy);
  await wrap.click();
  await expect(wrap).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect(await code.textContent()).toBe(source);
  await expect.poll(overflow).toBeLessThanOrEqual(1);
  await block.getByRole('button', { name: '全屏查看' }).last().click();
  await expect(wrap).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('html')).toHaveAttribute('data-reading-code', 'mobile');
  for (const width of [768, 769, 820, 320]) {
    await page.setViewportSize({ width, height: 740 });
    // WebKit may subtract a scrollbar at the breakpoint.
    const phone = await page.evaluate(() => window.matchMedia('(max-width: 768px)').matches);
    if (width !== 769) expect(phone).toBe(width <= 768);
    await expect(code).toHaveCSS('white-space', phone ? 'pre-wrap' : 'pre');
  }
  await expect.poll(overflow).toBeLessThanOrEqual(1);
  const row = block.locator('.mac-toolbar-row');
  expect(await row.evaluate((el) => el.clientHeight)).toBeLessThan(60);
});

test('fullscreen reflow keeps the first visible source line and handles long unbroken tokens', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 600 });
  await page.addInitScript(() => {
    if (window !== window.top) return;
    localStorage.setItem('appearance-reading', JSON.stringify({ scaleVersion: 2, code: 'wrap', fontSize: 130 }));
  });
  await page.goto('/en/post/getting-started', { waitUntil: 'domcontentloaded' });
  await page.locator('.code-block-wrapper button').first().waitFor({ state: 'attached' });
  await page.locator('article .custom-content').evaluate((container) => {
    const pre = document.createElement('pre');
    const code = document.createElement('code');
    for (let i = 0; i < 80; i++) {
      const line = document.createElement('span');
      line.className = 'line';
      line.textContent = `line_${i}_${'x'.repeat(120)}`;
      code.append(line, '\n');
    }
    pre.append(code);
    container.prepend(pre);
    document.dispatchEvent(new Event('content:decrypted'));
  });
  const block = page.locator('.code-block-wrapper').filter({ hasText: 'line_39_' });
  await expect(block.locator('pre code')).toHaveCSS('white-space', 'pre-wrap');
  await block.getByRole('button', { name: 'Full screen' }).last().click();
  const dialog = page.getByRole('dialog', { name: 'Full screen' });
  const wrap = dialog.getByRole('button', { name: 'Word wrap' });
  await expect(wrap).toHaveAttribute('aria-pressed', 'true');
  const line = dialog.locator('.line').nth(39);
  const top = () => line.evaluate((el) => el.getBoundingClientRect().top);
  const overflow = () => dialog.locator('pre').evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(await overflow()).toBeLessThanOrEqual(1);
  await line.evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
  // Firefox scrollIntoView aligns the line box, which can be a few pixels
  // above or below the glyph bounds. Our anchor is the scrollport edge.
  const edge = await dialog.locator('pre').evaluate((el) => el.parentElement?.getBoundingClientRect().top ?? -1);
  // Start partway down a very long source line. Collapsing it should
  // leave that line in view even though it is now shorter than the offset.
  await dialog.locator('pre').evaluate((el) => el.parentElement?.scrollBy({ top: 60, behavior: 'instant' }));
  expect(await top()).toBeLessThan(edge - 50);
  await wrap.press('Enter');
  await expect.poll(overflow).toBeGreaterThan(100);
  await expect.poll(async () => Math.abs((await top()) - edge)).toBeLessThan(2);
  await wrap.press('Enter');
  await expect.poll(overflow).toBeLessThanOrEqual(1);
  await expect.poll(async () => Math.abs((await top()) - edge)).toBeLessThan(2);
  await expect(page.locator('html')).toHaveAttribute('data-reading-code', 'wrap');
});
