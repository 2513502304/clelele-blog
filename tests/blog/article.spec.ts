import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    return url.hostname === '127.0.0.1' && !url.pathname.startsWith('/api/') ? route.continue() : route.abort();
  });
});

test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map((error) => error.message)).toEqual([]);
});

test('highlighted code keeps readable text contrast in both color schemes', async ({ page }) => {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await page.goto('/post/astro-koharu-guide', { waitUntil: 'domcontentloaded' });
    if (colorScheme === 'dark') await expect(page.locator('html')).toHaveClass(/\bdark\b/);
    else await expect(page.locator('html')).not.toHaveClass(/\bdark\b/);
    const ratios = await page.locator('article.prose pre.astro-code code span[style]').evaluateAll((nodes) => {
      const luminance = (color: string) => {
        const [r, g, b] =
          color.match(/\d+/g)?.map((component) => {
            const x = Number(component) / 255;
            return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
          }) ?? [];
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      // Compare one real token per Shiki style against the block it belongs to.
      const samples = new Map(nodes.map((node) => [node.getAttribute('style'), node]));
      return Array.from(samples.values(), (node) => {
        const foreground = luminance(getComputedStyle(node).color);
        const background = luminance(getComputedStyle(node.closest('pre') as HTMLElement).backgroundColor);
        return (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
      });
    });
    expect(ratios.length).toBeGreaterThan(5);
    expect(Math.min(...ratios)).toBeGreaterThanOrEqual(4.5);
  }
});

test.describe('base article markup', () => {
  test.use({ javaScriptEnabled: false });
  test('an article summary can be read before scripts load', async ({ page }) => {
    await page.goto('/en/post/getting-started');
    const panel = page.locator('details[data-article-summary]');
    const body = panel.locator('#summary-panel-content');
    await expect(body).toBeHidden();
    await panel.locator('summary').focus();
    await page.keyboard.press('Enter');
    await expect(body).toBeVisible();
    await expect(body).not.toHaveText('');
    await page.keyboard.press('Space');
    await expect(body).toBeHidden();
  });
});

test('opening a summary reserves its lines and switching to reduced motion immediately completes the text', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const response = await page.goto('/ja/post/getting-started');
  expect(await response?.text()).not.toMatch(/component-(export|url)="[^"]*(SeriesNavigation|SeriesPostList|SummaryPanel)/);
  const panel = page.locator('[data-article-summary]');
  const trigger = panel.locator('summary');
  const full = panel.locator('[data-summary-text]');
  const cursor = panel.locator('.typewriter-cursor');
  const size = () => panel.evaluate((el) => el.getBoundingClientRect().height);
  await panel.evaluate((el) => {
    el.dataset.speed = '300';
  });
  await trigger.click();
  await expect(cursor).toBeVisible();
  const typingHeight = await size();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(cursor).toHaveCount(0);
  await expect(full).not.toHaveClass(/sr-only/);
  await expect(full).toBeVisible();
  expect(Math.abs((await size()) - typingHeight)).toBeLessThan(2);
  await trigger.click();
  await expect(full).toBeHidden();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await trigger.click();
  await expect(full).toBeVisible();
  await expect(cursor).toHaveCount(0);
});

test('common articles skip the tweet renderer and unavailable embeds retain a link to the original', async ({ page }) => {
  const modules: string[] = [];
  await page.route(/\/TweetEmbed[.]/, (route) => {
    if (route.request().resourceType() !== 'script') return route.continue();
    modules.push(route.request().url());
    return route.abort();
  });
  await page.goto('/en/post/getting-started');
  await expect(page.locator('.code-block-wrapper').first()).toBeVisible();
  expect(modules).toHaveLength(0);
  await page.goto('/post/markdown-features', { waitUntil: 'domcontentloaded' });
  const link = page.locator('[data-tweet-embed]').first().getByRole('link', { name: '在 X 上查看原帖' });
  await expect(link).toHaveText('在 X 上查看原帖');
  await expect(link).toHaveAttribute('href', 'https://x.com/i/status/1997059920936775706');
  await expect(page.locator('[data-tweet-embed]').first().getByRole('link')).toHaveCount(1);
  expect(modules.length).toBeGreaterThan(0);
});

test('a spoiler toggles once per tap or key even after in-place content refresh', async ({ page }) => {
  await page.goto('/post/markdown-features', { waitUntil: 'domcontentloaded' });
  // The code toolbars above this example mount asynchronously. Let those rows
  // take their space before aiming a physical click at this short inline span.
  await expect(page.locator('.code-block-wrapper button').first()).toBeAttached();
  const spoiler = page.locator('.spoiler.blur').first();
  await spoiler.evaluate((node) => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await page.evaluate(() => document.fonts.ready);
  await expect(spoiler).toHaveAttribute('aria-pressed', 'false');
  await spoiler.click();
  await expect(spoiler).toHaveClass(/revealed/);
  await page.evaluate(() => document.dispatchEvent(new Event('content:decrypted')));
  await spoiler.focus();
  await page.keyboard.press('Space');
  await expect(spoiler).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Enter');
  await expect(spoiler).toHaveClass(/revealed/);
});

test('code tools stay visible offline, announce clipboard failures and copy the original source', async ({ page }) => {
  const icons: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).hostname.includes('iconify')) icons.push(request.url());
  });
  await page.addInitScript(() => {
    if (window !== window.top) return;
    // The inline toolbar can copy plain text without serializing any
    // highlighted markup. Only the requested viewer needs that HTML.
    const html = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
    const read = html?.get;
    if (!read) throw new Error('Missing innerHTML getter');
    let listings = 0;
    Object.defineProperty(window, 'serializedListings', { get: () => listings });
    Object.defineProperty(Element.prototype, 'innerHTML', {
      ...html,
      get() {
        if (this.matches('.code-block-wrapper pre > code')) listings++;
        return read.call(this);
      },
    });
    let denied = true;
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        async writeText(text: string) {
          if (denied) {
            denied = false;
            throw new DOMException('Denied', 'NotAllowedError');
          }
          Reflect.set(window, 'copiedText', text);
        },
      },
    });
  });
  await page.setViewportSize({ width: 390, height: 740 });
  await page.goto('/en/post/getting-started');
  const block = page.locator('.code-block-wrapper').first();
  const full = block.getByRole('button', { name: 'Full screen' });
  const copy = block.getByRole('button', { name: 'Copy' });
  await expect(full).toHaveCount(2);
  await expect(full.first().locator('svg')).toBeAttached();
  await expect(full.last().locator('svg')).toBeVisible();
  await expect(copy.locator('svg')).toBeVisible();
  const source = await block.locator('pre code').textContent();
  expect(source?.length).toBeGreaterThan(0);
  await copy.focus();
  await page.keyboard.press('Enter');
  await expect(block.getByRole('status')).toContainText('Copy failed');
  await expect(block.getByRole('status')).toBeInViewport();
  await page.keyboard.press('Space');
  await expect(block.getByRole('status')).toHaveText('Copied');
  expect(await page.evaluate(() => Reflect.get(window, 'copiedText'))).toBe(source);
  expect(await page.evaluate(() => Reflect.get(window, 'serializedListings'))).toBe(0);
  await full.first().focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Full screen' });
  await expect(dialog.locator('pre code')).toHaveText(source ?? '');
  expect(await page.evaluate(() => Reflect.get(window, 'serializedListings'))).toBe(1);
  const close = dialog.getByRole('button', { name: 'Close' });
  await expect(close.locator('svg')).toBeVisible();
  await expect
    .poll(async () => {
      const target = await close.boundingBox();
      return Math.min(target?.width ?? 0, target?.height ?? 0);
    })
    .toBeGreaterThanOrEqual(24);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(full.first()).toBeFocused();
  expect(icons).toEqual([]);
});

test('the cover copies a clean localized article address and offers manual selection on failure', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        async writeText(text: string) {
          Reflect.set(window, 'pageAddress', text);
        },
      },
      configurable: true,
    });
  });
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/en/post/getting-started?utm_source=sample');
  const trigger = page.getByRole('button', { name: 'Copy link', exact: true });
  await expect(trigger).toBeEnabled();
  await trigger.focus();
  await page.keyboard.press('Enter');
  const url = new URL(page.url());
  const expected = url.origin + url.pathname;
  await expect(page.locator('copy-page-link output')).toHaveText('Copied');
  expect(await page.evaluate(() => Reflect.get(window, 'pageAddress'))).toEqual(expected);
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: /Copy failed/ });
  const input = dialog.getByRole('textbox', { name: 'Copy link' });
  await expect(input).toHaveValue(expected);
  await expect(input).toBeFocused();
  expect(await input.evaluate((el: HTMLInputElement) => (el.selectionEnd ?? 0) - (el.selectionStart ?? 0))).toBe(
    expected.length,
  );
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('page link sharing retains public gallery filters, titles and real section targets', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        async writeText(text: string) {
          Reflect.set(window, 'shared', text);
        },
      },
    });
  });
  await page.goto('/ja/categories');
  const button = page.getByRole('button', { name: 'リンクをコピー', exact: true });
  await expect(button).toBeEnabled();
  // Use the same cover with synthetic history entries so no gallery service is required.
  for (const suffix of ['', '/index', '/examples/']) {
    const base = new URL(`/ja/image-style-prompt-gallery${suffix}`, page.url());
    await page.evaluate((path) => {
      history.replaceState(history.state, '', path);
    }, `${base.pathname}?tag=art&layout=grid&edit=1&dir=asc&utm_source=test#site-header`);
    await button.click();
    await expect
      .poll(() => page.evaluate(() => Reflect.get(window, 'shared')))
      .toEqual(`${base.href}?tag=art&layout=grid&dir=asc#site-header`);
  }
});
