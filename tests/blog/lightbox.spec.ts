import { expect, test } from '@playwright/test';

for (const width of [390, 1280]) {
  test(`the local article image reserves its final space at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 720 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    let release = () => {};
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    let requested = false;
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === '/img/cover/3.webp') {
        requested = true;
        await pending;
      }
      return url.hostname === '127.0.0.1' && !url.pathname.startsWith('/api/') ? route.continue() : route.abort();
    });
    const image = page.locator('img.markdown-image[alt="示例图片"]');
    const spoiler = page.locator('.spoiler.blur').first();
    const size = () => image.evaluate((img) => img.closest('figure')?.getBoundingClientRect().height ?? 0);
    let before = 0;
    try {
      await page.goto('/post/markdown-features', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('.code-block-wrapper button').first()).toBeAttached();
      await spoiler.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await expect.poll(() => requested).toBe(true);
      await expect(image).not.toHaveClass(/loaded/);
      before = await size();
    } finally {
      release();
    }
    await expect(image).toHaveClass(/loaded/);
    expect(before).toBeGreaterThan(140);
    expect(Math.abs((await size()) - before)).toBeLessThan(2);
    await spoiler.click();
    await expect(spoiler).toHaveAttribute('aria-pressed', 'true');
    expect(await page.pageErrors()).toEqual([]);
  });
}

for (const [width, height] of [
  [200, 100],
  [650, 1500],
]) {
  test(`the ${width}×${height} local placeholder keeps its width, height and caption after decoding`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    let release = () => {};
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname !== '/img/cover/3.webp') {
        return url.hostname === '127.0.0.1' && !url.pathname.startsWith('/api/') ? route.continue() : route.abort();
      }
      await pending;
      return route.fulfill({
        contentType: 'image/svg+xml',
        body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"/>`,
      });
    });
    const image = page.locator('img.markdown-image[alt="示例图片"]');
    const figure = page.locator('figure').filter({ has: image });
    const geometry = () => figure.evaluate((el: HTMLElement) => [el.offsetWidth, el.offsetHeight]);
    let before: number[];
    try {
      await page.goto('/post/markdown-features', { waitUntil: 'domcontentloaded' });
      // Reuse the article's figure, caption and enhancement path with two
      // intrinsic sizes that the wide demo illustration does not exercise.
      await image.evaluate(
        (img, [w, h]) => {
          img.setAttribute('width', String(w));
          img.setAttribute('height', String(h));
          const wrapper = img.closest('figure');
          wrapper?.style.setProperty('--image-width', `${w}px`);
          wrapper?.style.setProperty('--image-ratio', `${w} / ${h}`);
        },
        [width, height],
      );
      await image.scrollIntoViewIfNeeded();
      await expect(image).not.toHaveClass(/loaded/);
      before = await geometry();
    } finally {
      release();
    }
    await expect(image).toHaveClass(/loaded/);
    await expect(figure.locator('figcaption')).toBeVisible();
    expect(before[0]).toBe(Math.round(Math.min(width, (720 * 0.7 * width) / height)));
    expect(await geometry()).toEqual(before);
  });
}

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('article images and captions do not require the lightbox script', async ({ page }) => {
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url());
      return url.hostname === '127.0.0.1' && !url.pathname.startsWith('/api/') ? route.continue() : route.abort();
    });
    await page.goto('/post/markdown-features');
    const image = page.locator('img.markdown-image[alt="示例图片"]');
    await image.scrollIntoViewIfNeeded();
    await expect(image).toHaveCSS('opacity', '1');
    await expect(page.locator('figcaption').filter({ hasText: '示例图片' })).toBeVisible();
    await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    const dimensions = await image.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight]);
    await expect(image).toHaveAttribute('width', String(dimensions[0]));
    await expect(image).toHaveAttribute('height', String(dimensions[1]));
  });
});

test('readers can open images and adjust zoom when the preference store is blocked', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/api/**', (route) => route.abort());
  await page.addInitScript(() => {
    // Isolate the lightbox preference from the other islands on this page.
    for (const method of ['getItem', 'setItem'] as const) {
      const original = Storage.prototype[method];
      Storage.prototype[method] = function (key: string, value?: string) {
        if (key === 'image-lightbox-zoom-sensitivity') throw new DOMException('Storage blocked', 'SecurityError');
        return Reflect.apply(original, this, value === undefined ? [key] : [key, value]);
      };
    }
  });
  await page.goto('/post/markdown-features');
  const image = page.locator('.custom-content img.markdown-image[alt="示例图片"]');
  await image.scrollIntoViewIfNeeded();
  await expect(image).toHaveClass(/loaded/);
  await image.click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: '缩放灵敏度' }).click();
  const sensitivity = dialog.getByRole('slider', { name: '缩放灵敏度' });
  await expect(sensitivity).toHaveValue('0.55');
  await sensitivity.press('ArrowRight');
  await expect(sensitivity).toHaveValue('0.6');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect(errors).toEqual([]);
});

for (const { path, retryLabel, openLabel } of [
  { path: '/post/markdown-features', retryLabel: '重新加载图片', openLabel: '放大查看' },
  { path: '/en/post/getting-started', retryLabel: 'Retry image', openLabel: 'Open image preview' },
  { path: '/ja/post/getting-started', retryLabel: '画像を再読み込み', openLabel: '画像を拡大表示' },
]) {
  test(`${path} restores a failed article image without losing the keyboard or duplicating requests`, async ({ page }) => {
    let attempts = 0;
    let release = () => {};
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url());
      return url.hostname === '127.0.0.1' && !url.pathname.startsWith('/api/') ? route.continue() : route.abort();
    });
    await page.route('**/article-retry.svg', async (route) => {
      if (++attempts === 1) return route.abort();
      await pending;
      return route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="90" height="60"><rect width="90" height="60" fill="pink"/></svg>',
      });
    });
    await page.goto(path, { waitUntil: 'domcontentloaded' });
    await page
      .locator('.custom-content')
      .first()
      .evaluate((article) => {
        const wrapper = document.createElement('figure');
        wrapper.id = 'offline-fixture';
        wrapper.className = 'markdown-image-wrapper';
        const img = new Image();
        img.loading = 'lazy';
        img.src = '/article-retry.svg';
        img.className = 'markdown-image';
        img.alt = 'Mock photo';
        wrapper.append(img);
        article.prepend(wrapper);
        document.dispatchEvent(new Event('content:decrypted'));
      });
    const wrapper = page.locator('#offline-fixture');
    const retry = wrapper.getByRole('button', { name: retryLabel, exact: true });
    try {
      await wrapper.scrollIntoViewIfNeeded();
      await expect(retry).toBeVisible();
      await expect(wrapper).toContainText('Mock photo');
      await retry.press('Enter');
      await expect(retry).toHaveAttribute('aria-disabled', 'true');
      await retry.press('Enter');
      await expect.poll(() => attempts).toBe(2);
    } finally {
      release();
    }
    const open = wrapper.getByRole('button', { name: openLabel, exact: true });
    await expect(retry).toHaveCount(0);
    await expect(open).toBeFocused();
    await expect(open).toHaveCSS('opacity', '1');
    expect(attempts).toBe(2);
    await open.press('Enter');
    await expect(page.locator('[data-image-lightbox]')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-image-lightbox]')).toHaveCount(0);
    expect(await page.pageErrors()).toEqual([]);
  });
}
