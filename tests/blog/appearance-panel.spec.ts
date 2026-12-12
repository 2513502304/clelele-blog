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
