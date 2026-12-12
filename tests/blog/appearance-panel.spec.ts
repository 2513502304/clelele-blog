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
    await expect(tabs).toHaveCount(5);
    for (const tab of await tabs.all()) {
      await expect(tab).toHaveCSS('font-size', '12px');
      expect(await tab.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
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

test('taps during the initial native capture reach only the intended appearance controls', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Chromium temporarily routes pointer input to the root during capture.');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await page.locator('[data-appearance-toggle]').click();
  const root = page.locator('html');
  const center = (id: string) =>
    page.locator(`[data-palette-id="${id}"]`).evaluate((button) => {
      const box = button.getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    });
  const paper = page.locator('[data-palette-id="paper"]');
  await paper.click({ trial: true });
  const a = await center('sakura');
  const b = await center('porcelain');
  const c = await center('harbor');
  // Hold the browser in its real pre-ready phase without timing assumptions.
  await page.evaluate(() => {
    const start = document.startViewTransition.bind(document);
    Object.defineProperty(document, 'startViewTransition', {
      configurable: true,
      value: (apply: () => void) => {
        Reflect.deleteProperty(document, 'startViewTransition');
        return start(async () => {
          document.documentElement.dataset.holding = 'true';
          await new Promise<void>((resolve) => window.addEventListener('resume-capture', () => resolve(), { once: true }));
          apply();
        });
      },
    });
    const other = document.createElement('button');
    other.style.cssText = 'position:fixed;inset:4px auto auto 4px;width:48px;height:48px;z-index:9999';
    other.onclick = () => {
      document.documentElement.dataset.unrelatedClick = 'true';
    };
    document.body.append(other);
  });
  await paper.click();
  await page.waitForFunction(() => document.documentElement.dataset.holding, null, { polling: 20 });
  // Keep using discrete taps here. A standalone mouse.move waits for a
  // frame, which cannot paint until the native capture has been released.
  await page.mouse.click(24, 24);
  await page.mouse.click(a.x, a.y);
  await page.mouse.click(b.x, b.y);
  await page.mouse.click(c.x, c.y);
  await page.evaluate(() => window.dispatchEvent(new Event('resume-capture')));
  await expect(root).toHaveAttribute('data-appearance', 'harbor');
  await expect(root).not.toHaveAttribute('data-unrelated-click');
  await expect(root).not.toHaveClass(/appearance-transition/);
  await page.locator('.appearance-undo').click();
  await expect(root).toHaveAttribute('data-appearance', 'paper');
});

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

test('each palette has its own illustration while the name and selection stay readable', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-appearance-toggle]').click();
  const presets = page.locator('button[data-palette-id]');
  await expect(presets).toHaveCount(24);
  const marks = presets.locator('svg.palette-mark');
  await expect(marks).toHaveCount(18);
  for (const width of [320, 1440]) {
    await page.setViewportSize({ width, height: 840 });
    const samples = await presets.evaluateAll((buttons) =>
      buttons.map((button) => {
        const swatch = button.querySelector('.appearance-swatch');
        const art = swatch?.querySelector<SVGSVGElement>('svg.palette-mark, svg.palette-print');
        if (!swatch || !art) throw new Error(`Missing illustration on ${button.textContent}`);
        const box = swatch.getBoundingClientRect();
        const bounds = art.getBoundingClientRect();
        const mark = art.classList.contains('palette-mark');
        return {
          name: button.lastElementChild?.textContent,
          id: button.getAttribute('data-palette-id'),
          shape: art.innerHTML,
          hidden: art.getAttribute('aria-hidden'),
          sameInk: getComputedStyle(art).color === getComputedStyle(swatch).color,
          // Keep the top right clear for the 17px check and its 5px inset.
          fits: !mark || (bounds.width >= 32 && bounds.top >= box.top + 22 && bounds.bottom <= box.bottom),
        };
      }),
    );
    expect(new Set(samples.map(({ shape }) => shape)).size).toBe(samples.length);
    for (const { shape, ...sample } of samples) {
      expect(shape).toContain('<path');
      expect(sample, sample.id ?? '').toMatchObject({ hidden: 'true', sameInk: true, fits: true });
      expect(sample.name).toBeTruthy();
    }
  }
});

test('small labels and selected actions keep their contrast on all solid panels', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-appearance-toggle]').click();
  await page.locator('[data-palette-id="paper"]').click();
  await page.locator('.appearance-undo').hover();
  const results = await page.locator('.appearance-panel').evaluate((panel) => {
    // Canvas resolves both rgb() and the browser-specific serialization of color-mix().
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('Missing canvas');
    const luminance = (color: string) => {
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b] = Array.from(context.getImageData(0, 0, 1, 1).data, (channel) => {
        const x = channel / 255;
        return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (selector: string) => {
      const node = panel.querySelector(selector);
      if (!node) throw new Error(`Missing ${selector}`);
      const style = getComputedStyle(node);
      luminance(getComputedStyle(panel).backgroundColor);
      const background = luminance(style.backgroundColor);
      const text = luminance(style.color);
      return (Math.max(background, text) + 0.05) / (Math.min(background, text) + 0.05);
    };
    const root = document.documentElement;
    root.dataset.readingTransparency = 'solid';
    return [false, true].flatMap((dark) => {
      root.classList.toggle('dark', dark);
      return Array.from(panel.querySelectorAll<HTMLElement>('[data-palette-id]'), ({ dataset }) => {
        root.dataset.appearance = dataset.paletteId;
        return {
          palette: dataset.paletteId,
          dark,
          ratio: Math.min(
            contrast('.appearance-tabs [aria-pressed=true]'),
            contrast('.appearance-heading span'),
            contrast('.appearance-undo'),
          ),
        };
      });
    });
  });
  expect(results).toHaveLength(48);
  expect(results.filter(({ ratio }) => ratio < 4.5)).toEqual([]);
});

test('the settings module waits for intent and keeps the first tap even on a slow connection', async ({ page }) => {
  let requestCount = 0;
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/\/ThemePanel[.]/, async (route) => {
    if (route.request().resourceType() !== 'script') return route.continue();
    requestCount++;
    await held;
    await route.continue();
  });
  await page.goto('/en/');
  const button = page.locator('[data-appearance-toggle]');
  const panel = page.locator('.appearance-panel');
  await expect(button).toBeVisible();
  expect(requestCount).toBe(0);
  try {
    await button.click();
    await expect(page.locator('[data-panel-notice="loading"]')).toBeVisible();
    await expect.poll(() => requestCount).toBe(1);
    await page.keyboard.press('Escape');
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(button).toBeFocused();
    await expect(page.locator('[data-panel-notice]')).toHaveCount(0);
    await button.click();
  } finally {
    release();
  }
  await expect(panel).toBeVisible();
  await expect(panel.locator('.appearance-heading')).toBeFocused();
  await expect(page.locator('[data-panel-notice]')).toHaveCount(0);
  expect(requestCount).toBe(1);
  await page.keyboard.press('Escape');
  await expect(button).toBeFocused();
  // A resolved module should open without flashing or announcing another loading message.
  const flashed = await button.evaluate(async (el: HTMLButtonElement) => {
    let shown = false;
    const observer = new MutationObserver(() => {
      if (document.querySelector('[data-panel-notice]')) shown = true;
    });
    observer.observe(document.body, { childList: true, subtree: true });
    el.click();
    await new Promise(requestAnimationFrame);
    observer.disconnect();
    return shown;
  });
  expect(flashed).toBe(false);
  await expect(panel).toBeVisible();
  expect(requestCount).toBe(1);
});

test('failed settings download keeps a localized exit and leaves navigation usable', async ({ page }) => {
  await page.route(/\/ThemePanel[.]/, (route) =>
    route.request().resourceType() === 'script' ? route.abort() : route.continue(),
  );
  await page.goto('/ja/');
  const button = page.locator('[data-appearance-toggle]');
  await button.click();
  const notice = page.locator('[data-panel-notice="failed"]');
  await expect(notice).toContainText('設定を読み込めません');
  await notice.getByRole('button', { name: 'テーマ設定を閉じる' }).click();
  await expect(notice).toHaveCount(0);
  await expect(button).toBeFocused();
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await page.locator('#site-header [data-search-trigger]').click();
  await expect(page.getByRole('dialog', { name: 'このサイトを検索' })).toBeVisible();
});
