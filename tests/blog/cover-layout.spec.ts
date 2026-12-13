import { expect, type Locator, type Page, test } from '@playwright/test';

const cover = {
  contentType: 'image/svg+xml',
  body: '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="100%" height="100%" fill="teal"/></svg>',
};

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== '127.0.0.1') return route.abort();
    if (url.pathname.startsWith('/api/site-assets/')) return route.fulfill(cover);
    return url.pathname.startsWith('/api/') ? route.abort() : route.continue();
  });
});

test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map((error) => error.message)).toEqual([]);
});

async function checkClearance(page: Page) {
  await expect(page.locator('[data-appearance-toggle]')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const bounds = await page.locator('.site-banner').evaluate((banner) => {
    const header = document.querySelector('#site-header')?.getBoundingClientRect();
    const art = banner.querySelector('.banner-image')?.getBoundingClientRect();
    const frame = banner.getBoundingClientRect();
    const title = banner.querySelector('h1')?.getBoundingClientRect();
    const copy = banner.querySelector('.banner-copy')?.getBoundingClientRect();
    const palette = document.querySelector('[data-appearance-toggle]')?.getBoundingClientRect();
    if (!header || !art || !title || !copy || !palette) throw new Error('Missing cover or navigation');
    return {
      above: title.top - header.bottom,
      below: frame.bottom - copy.bottom,
      tools: palette.top - header.bottom,
      width: art.width - frame.width,
      height: art.height - frame.height,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
  expect(bounds.above).toBeGreaterThanOrEqual(4);
  expect(bounds.below).toBeGreaterThanOrEqual(40);
  expect(bounds.tools).toBeGreaterThanOrEqual(0);
  expect(Math.abs(bounds.width)).toBeLessThan(1);
  expect(Math.abs(bounds.height)).toBeLessThan(1);
  expect(bounds.overflow).toBeLessThanOrEqual(0);
}

for (const [path, width, height, fontSize, textSize] of [
  ['/post/note/shoka-features/', 320, 568, 130, 140],
  ['/en/post/getting-started/', 568, 320, 100, 100],
  ['/ja/post/getting-started/', 736, 360, 130, 140],
  ['/weekly/', 568, 320, 130, 140],
] as const) {
  test(`a short cover clears the header and keeps links reachable on ${path} at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(
      ({ fontSize, textSize }) => {
        if (window !== window.top) return;
        localStorage.setItem('appearance-reading', JSON.stringify({ fontSize, scaleVersion: 2 }));
        localStorage.setItem('appearance-scenery', JSON.stringify({ textSize }));
      },
      { fontSize, textSize },
    );
    await page.goto(path, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.site-banner .banner-image')).toHaveJSProperty('naturalWidth', 1200);
    await checkClearance(page);
    // A visibility assertion alone misses a floating button covering the copy action.
    const controls = page.locator('.site-banner :is(copy-page-link button, .banner-copy a:visible)');
    expect(await controls.count()).toBeGreaterThan(0);
    for (const control of await controls.all()) await control.click({ trial: true, timeout: 5000 });
  });
}

test('the owner can edit a compact cover without obscuring the copy action or the floating tools', async ({ page }) => {
  await page.route('**/api/site-profile/access', (route) => route.fulfill({ status: 200 }));
  await page.addInitScript(() => {
    if (window !== window.top) return;
    localStorage.setItem('appearance-reading', JSON.stringify({ scaleVersion: 2, fontSize: 130 }));
    localStorage.setItem('appearance-scenery', JSON.stringify({ frame: 'compact' }));
  });
  for (const [path, label, width, height] of [
    ['/en/post/getting-started/', 'Change cover', 667, 375],
    ['/ja/post/getting-started/', 'カバーを変更', 320, 568],
    ['/post/astro-koharu-guide/', '更换横幅', 320, 568],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(path);
    await checkClearance(page);
    const edit = page.getByRole('link', { name: label, exact: true });
    await edit.focus();
    await expect(edit).toHaveCSS('opacity', '1');
    const ratio = await edit.evaluate((link) => {
      const frame = link.closest('.site-banner');
      const copy = frame?.querySelector('.banner-copy')?.getBoundingClientRect();
      const crop = frame?.getBoundingClientRect();
      const button = link.getBoundingClientRect();
      if (!copy || !crop || button.top <= copy.bottom || button.bottom >= crop.bottom) return 0;
      // Exercise the real crop handoff, keeping this test out of the admin interface.
      link.addEventListener('click', (event) => event.preventDefault(), { once: true });
      return crop.width / crop.height;
    });
    expect(ratio).toBeGreaterThan(0);
    await edit.click();
    await expect(edit).toHaveAttribute('href', `/admin?asset=posts&frame=${ratio}`);
    await page.locator('.site-banner copy-page-link button').click({ trial: true });
    await page.locator('[data-appearance-toggle]').click({ trial: true });
  }
});

test('a roomy screen keeps both original crops and the optical center of the article heading', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 864 });
  for (const [path, fraction, lift] of [
    ['/en/post/getting-started/', 0.6, 0.08],
    ['/weekly/', 0.7, null],
  ] as const) {
    await page.goto(path);
    await checkClearance(page);
    const { height, center, offset } = await page.locator('.site-banner').evaluate((banner, lift) => {
      const copy = banner.querySelector('.banner-copy')?.getBoundingClientRect();
      if (!copy) throw new Error('Missing banner copy');
      return {
        height: banner.getBoundingClientRect().height,
        center: copy.top + copy.bottom,
        offset:
          lift === null ? 1.5 * Number.parseFloat(getComputedStyle(document.documentElement).fontSize) : lift * innerHeight,
      };
    }, lift);
    expect(Math.abs(height - 864 * fraction)).toBeLessThan(1);
    expect(Math.abs(center - (height - offset))).toBeLessThan(1);
  }
});

async function bannerSettings(page: Page) {
  await page.locator('[data-appearance-toggle]').click();
  const panel = page.locator('.appearance-panel');
  await panel.locator('.appearance-tabs button').nth(2).click();
  await expect(panel.locator('[data-banner-frame]')).toHaveCount(3);
  return panel;
}

function chooseArtwork(panel: Locator, key: string) {
  return panel.locator(`.scenery-artworks label:has(input[value="${key}"])`).click();
}

test('three heights keep the crop preview honest without moving the controls or reloading the cover', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let requests = 0;
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/site-assets/posts') requests++;
  });
  await page.goto('/post/astro-koharu-guide');
  await page.evaluate(() => document.fonts.ready);
  const panel = await bannerSettings(page);
  const full = panel.locator('[data-banner-frame="full"]');
  await expect(full).toHaveAttribute('aria-pressed', 'true');
  const anchor = await full.boundingBox();
  for (const frame of ['full', 'medium', 'compact']) {
    const button = panel.locator(`[data-banner-frame="${frame}"]`);
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    const image = await page.locator('.site-banner .banner-image').boundingBox();
    if (!image || !anchor) throw new Error('Missing cover or frame button');
    if (frame === 'compact') expect(image.height).toBeLessThan(320);
    else expect(Math.abs(image.height - 844 * (frame === 'full' ? 0.6 : 0.42))).toBeLessThan(1);
    await expect
      .poll(async () => {
        const preview = await panel.locator('.scenery-preview').boundingBox();
        return preview && Math.abs(preview.width / preview.height - image.width / image.height);
      })
      .toBeLessThan(0.015);
    expect(Math.abs(((await full.boundingBox())?.y ?? 0) - anchor.y)).toBeLessThan(1);
  }
  await panel.locator('.scenery-looks button').last().click();
  await expect(page.locator('html')).toHaveAttribute('data-scene-frame', 'compact');
  expect(requests).toBe(1);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-scene-frame', 'compact');
  await checkClearance(page);
});

test('a frame change from the reader or a second tab keeps the current paragraph in view', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/post/astro-koharu-guide');
  const panel = await bannerSettings(page);
  const block = page.locator('article.prose > .custom-content > h2').nth(4);
  await block.evaluate(async (el) => {
    await document.fonts.ready;
    window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top - 120, behavior: 'instant' });
  });
  const drift = () => block.evaluate((el) => Math.abs(el.getBoundingClientRect().top - 120));
  await expect.poll(drift).toBeLessThan(2);
  await panel.locator('[data-banner-frame="compact"]').click();
  await expect.poll(drift).toBeLessThan(3);
  const other = await context.newPage();
  // Use a local empty document on the same origin. No second copy of the app is needed.
  await other.route('**/settings-tab', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await other.goto('/settings-tab');
  await other.evaluate(() => localStorage.setItem('appearance-scenery', JSON.stringify({ frame: 'medium' })));
  await expect(panel.locator('[data-banner-frame="medium"]')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(drift).toBeLessThan(3);
  await other.evaluate(() => localStorage.removeItem('appearance-scenery'));
  await expect(panel.locator('[data-banner-frame="full"]')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(drift).toBeLessThan(3);
  await other.close();
});

test('title backings follow the chosen ink, without making a short crop taller or changing the picture', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.addInitScript(() => {
    if (window === window.top) localStorage.setItem('appearance-reading', JSON.stringify({ fontSize: 130, scaleVersion: 2 }));
  });
  await page.goto('/post/astro-koharu-guide');
  const panel = await bannerSettings(page);
  await page.evaluate(() => document.fonts.ready);
  const banner = page.locator('.site-banner');
  const art = banner.locator('img.banner-image');
  const initialHeight = await banner.evaluate((el) => el.clientHeight);
  const filter = await art.evaluate((el) => getComputedStyle(el).filter);
  const paper = (selector: string) =>
    page.locator(`${selector} .banner-copy`).evaluate((el) => {
      const style = getComputedStyle(el, '::before');
      return [style.content, style.backgroundColor, style.filter, style.outlineStyle];
    });
  expect((await paper('.site-banner'))[0]).toBe('none');
  await panel.locator('[data-banner-frame="compact"]').click();
  expect(await banner.evaluate((el) => el.clientHeight)).toBeLessThanOrEqual(initialHeight);
  expect((await paper('.site-banner'))[2]).toContain('blur');
  await panel.locator('summary').filter({ hasText: '标题排印' }).click();
  const backing = panel.getByRole('combobox', { name: '文字底衬' });
  const ink = panel.getByRole('combobox', { name: '文字颜色' });
  await backing.selectOption('paper');
  await ink.selectOption('white');
  const card = await paper('.site-banner');
  expect(card[3]).toBe('solid');
  expect(await paper('.scenery-type-sample')).toEqual(card);
  expect(await paper('.scenery-preview')).toEqual(card);
  await ink.selectOption('ink');
  expect((await paper('.site-banner'))[1]).not.toBe(card[1]);
  await backing.selectOption('none');
  expect((await paper('.site-banner'))[0]).toBe('none');
  await backing.selectOption('soft');
  expect((await paper('.site-banner'))[2]).toContain('blur');
  await expect(art).toHaveCSS('filter', filter);
  await panel.getByRole('spinbutton', { name: '文字不透明度', exact: true }).fill('0');
  await expect(banner.locator('.banner-copy')).toHaveCSS('visibility', 'hidden');
});

test('emphasis in a series description keeps the selected ink on a paper backing', async ({ page }) => {
  await page.goto('/weekly/');
  const description = page.locator('.series-description .prose');
  // Cover inline Markdown even when the current weekly description is plain.
  await description.evaluate((el) => {
    el.innerHTML = '<p>本周的 <strong>推荐阅读</strong> 和 <a href="#test">链接</a></p>';
  });
  const panel = await bannerSettings(page);
  await panel.locator('summary').filter({ hasText: '标题排印' }).click();
  await panel.getByRole('combobox', { name: '文字底衬' }).selectOption('paper');
  for (const choice of ['ink', 'white']) {
    await panel.getByRole('combobox', { name: '文字颜色' }).selectOption(choice);
    const ink = await page.locator('.site-banner .banner-copy').evaluate((el) => getComputedStyle(el).color);
    await expect(description.locator('strong')).toHaveCSS('color', ink);
    await expect(description.locator('a')).toHaveCSS('color', ink);
  }
});

test('the lake illustration follows the lettering and restores the same photo, focus and ambient light', async ({ page }) => {
  let requests = 0;
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/site-assets/weekly') requests++;
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    if (window === window.top && !localStorage.getItem('appearance-scenery')) {
      localStorage.setItem('appearance-scenery', JSON.stringify({ focusX: 37, focusY: 84, ambientLight: 'halo' }));
    }
  });
  await page.goto('/weekly');
  const photo = page.locator('.site-banner img.banner-image');
  const surface = page.locator('.site-banner .banner-surface');
  const light = page.locator('#banner-ambient-light');
  await expect(light).toHaveAttribute('data-ready', 'true');
  const panel = await bannerSettings(page);
  const choices = panel.getByRole('group', { name: '横幅画面' });
  await expect(choices.getByRole('radio')).toHaveCount(4);
  const original = choices.getByRole('radio', { name: '站点图片' });
  await expect(original).toBeChecked();
  await original.focus();
  await page.keyboard.press('ArrowRight');
  const lake = choices.getByRole('radio', { name: '湖上行舟' });
  await expect(lake).toBeFocused();
  await expect(lake).toBeChecked();
  await expect(photo).toHaveCSS('visibility', 'hidden');
  await expect(light).not.toHaveAttribute('data-ready', 'true');
  await expect(panel.locator('.scenery-preview .banner-landscape')).toBeVisible();
  await expect(panel.locator('.scenery-looks i.banner-landscape')).toHaveCount(9);
  await expect(panel.locator('.scenery-recovery')).toHaveCount(0);
  const mask = await surface.evaluate((el) => getComputedStyle(el, '::before').maskImage);
  expect(mask).toContain('data:image/svg+xml');
  await panel.locator('summary').filter({ hasText: '标题排印' }).click();
  const ink = panel.getByRole('combobox', { name: '文字颜色' });
  await ink.selectOption('ink');
  const morning = await surface.evaluate((el) => getComputedStyle(el).backgroundImage);
  await ink.selectOption('white');
  await expect(surface).not.toHaveCSS('background-image', morning);
  await chooseArtwork(panel, 'site');
  await expect(photo).toHaveCSS('visibility', 'visible');
  await expect(photo).toHaveCSS('object-position', '37% 84%');
  await expect(light).toHaveAttribute('data-ready', 'true');
  expect(requests).toBe(1);
  await chooseArtwork(panel, 'lake');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-scene-artwork', 'lake');
  await expect(photo).toHaveCSS('visibility', 'hidden');
  await checkClearance(page);
});

test('an early failure keeps the cover in place through one reconnect and a manual retry', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const requests: string[] = [];
  await page.route('**/api/site-assets/posts*', async (route) => {
    const query = new URL(route.request().url()).search;
    requests.push(query);
    if (query !== '?retry=2') return route.fulfill({ status: 503, headers: { 'Cache-Control': 'no-store' } });
    return route.fulfill(cover);
  });
  await page.goto('/post/astro-koharu-guide');
  const banner = page.locator('.site-banner');
  const image = banner.locator('img.banner-image');
  await expect(banner).toHaveAttribute('data-cover-failed', '');
  await expect(image).toHaveAttribute('alt', '');
  await expect(image).toHaveCSS('visibility', 'hidden');
  const height = await banner.evaluate((el) => el.clientHeight);
  // Some preload scanners try a failed URL again when the parser reaches
  // the actual img element. Only the two explicit retries may vary the URL.
  const initial = requests.length;
  expect(initial).toBeGreaterThan(0);
  expect(requests.every((query) => !query)).toBe(true);
  const panel = await bannerSettings(page);
  const retry = panel.getByRole('button', { name: '重新加载站点图片' });
  await expect(retry).toBeEnabled();
  await chooseArtwork(panel, 'lake');
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(image).toHaveAttribute('src', '/api/site-assets/posts');
  await chooseArtwork(panel, 'site');
  expect(requests).toHaveLength(initial);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(() => requests.slice(initial)).toEqual(['?retry=1']);
  await expect(retry).toBeEnabled();
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(image).toHaveJSProperty('complete', true);
  await retry.click();
  await expect(image).toHaveJSProperty('naturalWidth', 1200);
  await expect(image).toHaveCSS('visibility', 'visible');
  await expect(retry).toHaveCount(0);
  await expect(panel.locator('.scenery-preview img')).toHaveCount(1);
  await expect(page.locator('#banner-ambient-light')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('html')).toHaveAttribute('data-scene-artwork', 'site');
  expect(await banner.evaluate((el) => el.clientHeight)).toBe(height);
  expect(requests.slice(initial)).toEqual(['?retry=1', '?retry=2']);
});

test('a failed custom cover needs no canvas and never retries an external image', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', { value: () => null });
    if (window === window.top)
      localStorage.setItem('appearance-scenery', JSON.stringify({ ambientLight: 'off', effect: 'none' }));
  });
  let attempts = 0;
  await page.route('https://cover.invalid/**', (route) => {
    attempts++;
    return route.abort();
  });
  await page.goto('/weekly');
  const banner = page.locator('.site-banner');
  await banner.locator('img.banner-image').evaluate((el: HTMLImageElement) => {
    el.src = 'https://cover.invalid/series.webp';
  });
  await expect(banner).toHaveAttribute('data-cover-failed', '');
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  const panel = await bannerSettings(page);
  await expect(panel.locator('.scenery-recovery')).toBeVisible();
  await expect(panel.locator('.scenery-recovery button')).toHaveCount(0);
  expect(attempts).toBe(1);
});

test('a chosen illustration survives a failed site photo, including all nine preview filters', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/api/site-assets/posts*', (route) => route.fulfill({ status: 503, body: '' }));
  await page.goto('/post/astro-koharu-guide');
  const banner = page.locator('.site-banner');
  const surface = banner.locator('.banner-surface');
  await expect(banner).toHaveAttribute('data-cover-failed', '');
  const size = await banner.evaluate((el) => el.clientHeight);
  const panel = await bannerSettings(page);
  const shape = (el: Element) => getComputedStyle(el, '::after').maskImage;
  const lake = await surface.evaluate(shape);
  const outlines = new Set([lake]);
  for (const choice of ['rail', 'stars']) {
    await chooseArtwork(panel, choice);
    await expect(panel.locator('.scenery-preview .banner-landscape')).toHaveAttribute('data-artwork', choice);
    await expect(panel.locator('.scenery-recovery')).toHaveCount(0);
    const outline = await surface.evaluate(shape);
    expect(outline).toContain('data:image/svg+xml');
    outlines.add(outline);
    const previews = panel.locator('.scenery-looks .banner-landscape');
    await expect(previews).toHaveCount(9);
    for (const preview of await previews.all()) expect(await preview.evaluate(shape)).toBe(outline);
    await panel.locator('.scenery-looks button').nth(2).click();
    expect(await surface.evaluate(shape)).toBe(outline);
    expect(await banner.evaluate((el) => el.clientHeight)).toBe(size);
  }
  expect(outlines.size).toBe(3);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-scene-artwork', 'stars');
  await checkClearance(page);
  const reopened = await bannerSettings(page);
  await expect(reopened.getByRole('radio', { name: '云上星台' })).toBeChecked();
  await chooseArtwork(reopened, 'site');
  await expect(reopened.locator('.scenery-recovery')).toBeVisible();
  expect(await surface.evaluate(shape)).toBe(lake);
});
