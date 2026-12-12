import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    return url.hostname === '127.0.0.1' && !url.pathname.startsWith('/api/') ? route.continue() : route.abort();
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

for (const [locale, width, height] of [
  ['en', 320, 635],
  ['ja', 390, 844],
  ['zh', 844, 390],
] as const) {
  test(`all settings tabs and actions stay reachable offline at ${width}×${height} in ${locale}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto(locale === 'zh' ? '/' : `/${locale}/`);
    const trigger = page.locator('[data-appearance-toggle]');
    await trigger.click();
    const panel = page.locator('.appearance-panel');
    const close = panel.locator('.appearance-icon');
    await expect(close.locator('svg')).toBeVisible();
    const tabs = panel.locator('.appearance-tabs button');
    await expect(tabs).toHaveCount(4);
    for (const tab of await tabs.all()) {
      await expect(tab).toBeInViewport({ ratio: 0.99 });
      await tab.click();
      await expect(tab).toHaveAttribute('aria-pressed', 'true');
      await expect(panel).toBeInViewport({ ratio: 0.99 });
      await expect(panel.locator('.appearance-footer button')).toBeInViewport({ ratio: 0.99 });
      const scroll = panel.locator('.appearance-scroll');
      await expect(scroll).toHaveAccessibleName((await tab.getAttribute('aria-label')) ?? '');
      expect(await scroll.evaluate((node) => node.scrollWidth <= node.clientWidth + 1 && node.scrollTop === 0)).toBe(true);
      await scroll.evaluate((node) => {
        node.scrollTop = node.scrollHeight;
      });
    }
    await close.click();
    await expect(panel).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });
}

test('printed palettes match the live page in both modes and keep independent reading choices', async ({ page }) => {
  await page.addInitScript(() => {
    if (window !== window.top) return;
    localStorage.setItem('appearance-reading', JSON.stringify({ scaleVersion: 2, font: 'sans', fontSize: 108 }));
  });
  await page.goto('/post/getting-started');
  await page.locator('[data-appearance-toggle]').click();
  const root = page.locator('html');
  const prints = page.locator('[data-palette-id]').filter({ has: page.locator('.palette-print') });
  await expect(prints).toHaveCount(6);
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await expect.poll(() => root.evaluate((el) => el.classList.contains('dark'))).toBe(colorScheme === 'dark');
    for (const button of await prints.all()) {
      await button.click();
      const id = (await button.getAttribute('data-palette-id')) ?? '';
      await expect(root).toHaveAttribute('data-appearance', id);
      await expect(root).toHaveAttribute('data-reading-font', 'sans');
      await expect(root).toHaveAttribute('data-reading-font-size', '108');
      const { sample, actual, texture } = await button.locator('.appearance-swatch').evaluate((el) => {
        const probe = document.createElement('span');
        const background = document.documentElement.classList.contains('dark') ? '--card' : '--background';
        probe.style.cssText = `background: hsl(var(${background})); color: hsl(var(--primary));`;
        document.body.append(probe);
        const colors = (e: Element) => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor];
        const actual = colors(probe);
        probe.remove();
        const stage = document.querySelector('.page-reading-stage');
        return { sample: colors(el), actual, texture: stage && getComputedStyle(stage).backgroundImage };
      });
      expect(sample, `${colorScheme} ${id}`).toEqual(actual);
      expect(texture).toContain('gradient');
    }
  }
  await page.reload();
  await expect(root).toHaveAttribute('data-appearance', 'orbit');
});
