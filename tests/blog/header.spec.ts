import { expect, test } from '@playwright/test';

for (const lang of ['/', '/en/', '/ja/']) {
  test(`header links fit between the phone breakpoint and a wide desktop on ${lang}`, async ({ page }) => {
    // The site's core controls must still be visible when the icon CDN is inaccessible.
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url());
      return url.hostname === '127.0.0.1' && !url.pathname.startsWith('/api/') ? route.continue() : route.abort();
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(lang);
    const header = page.locator('#site-header');
    const nav = header.getByRole('navigation');
    await expect(nav.getByRole('link').first().locator('svg')).toBeVisible();
    await expect(header.locator('button[aria-label*="·"] svg')).toBeVisible();
    await expect(page.locator('button.glass-float svg').first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready);

    for (const size of [100, 130]) {
      await page.evaluate((scale) => document.documentElement.style.setProperty('--reading-size', `${scale}%`), size);
      for (const width of [993, 1024, 1171, 1220, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        // WebKit can subtract a scrollbar from the media-query viewport. Cover
        // that mobile layout too, then retest the first actual desktop width.
        if (width === 993 && (await page.evaluate(() => matchMedia('(max-width: 992px)').matches))) {
          await expect(nav).toBeHidden();
          await expect(page.locator('#mobile-menu-container button')).toBeVisible();
          const scrollbar = await page.evaluate(() => innerWidth - document.documentElement.clientWidth);
          await page.setViewportSize({ width: width + scrollbar, height: 900 });
        }
        await expect(nav).toBeVisible();
        const fits = await nav.evaluate((el) => {
          const links = Array.from(el.querySelectorAll('a,button'));
          return (
            el.scrollWidth <= el.clientWidth &&
            document.documentElement.scrollWidth <= window.innerWidth &&
            links.every(
              (link) => link.clientHeight <= 3 * Number.parseFloat(getComputedStyle(document.documentElement).fontSize),
            )
          );
        });
        expect(fits, `${lang} at ${width}px and ${size}% reading size`).toBe(true);
      }
    }
    await page.setViewportSize({ width: 992, height: 900 });
    await expect(nav).toBeHidden();
    await expect(page.locator('#mobile-menu-container button')).toBeVisible();
  });
}
