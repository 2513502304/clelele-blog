import { expect, type Page, test } from '@playwright/test';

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

async function openInterface(page: Page) {
  await page.locator('[data-appearance-toggle]').click();
  await page.locator('.appearance-tabs button').nth(1).click();
  return page.locator('.appearance-panel');
}

for (const [path, width, scale, columns] of [
  ['/ja/', 320, 130, 1],
  ['/en/', 390, 100, 1],
  ['/', 768, 100, 2],
  ['/en/', 993, 130, 'responsive'],
  ['/', 1440, 100, 2],
] as const) {
  test(`layouts preserve links and reserve room for metadata on ${path} at ${width}px and ${scale}%`, async ({ page }) => {
    await page.setViewportSize({ width, height: 820 });
    await page.addInitScript(
      (fontSize) =>
        localStorage.setItem(
          'appearance-reading',
          JSON.stringify({
            fontSize,
            scaleVersion: 2,
            density: 'compact',
            corners: 'soft',
          }),
        ),
      scale,
    );
    await page.goto(path);
    const panel = await openInterface(page);
    const root = page.locator('html');
    const list = page.locator('[data-post-list]').first();
    const articles = list.locator('.post-item-card');
    const first = articles.first();
    const links = () => list.locator('a').evaluateAll((nodes) => nodes.map((el) => el.getAttribute('href')));
    const initial = await links();
    expect(initial.length).toBeGreaterThan(2);
    await expect(panel.locator('[data-card-layout="theme"]')).toHaveAttribute('aria-pressed', 'true');
    // Exercise the two-badge case even in a production build that omits drafts.
    await first.locator('.post-title').evaluate((el) => {
      for (const width of [78, 67]) {
        const badge = document.createElement('span');
        badge.style.cssText = `flex: none; width: ${width}px; height: 22px`;
        el.append(badge);
      }
    });
    await first.locator('h2').evaluate((el) => {
      el.textContent = 'variable-length-title'.repeat(9);
    });
    for (const layout of ['album', 'compact', 'text', 'theme']) {
      const choice = panel.locator(`[data-card-layout="${layout}"]`);
      await choice.click();
      await expect(root).toHaveAttribute('data-reading-cards', layout);
      await expect(root).toHaveAttribute('data-reading-font-size', String(scale));
      await expect(root).toHaveAttribute('data-reading-corners', 'soft');
      await expect(choice).toHaveAttribute('aria-pressed', 'true');
      await expect(first.locator('.post-cover')).toBeVisible({ visible: layout !== 'text' });
      await expect(first.locator('.post-title a')).toBeVisible();
      expect(await links()).toEqual(initial);
      const grouping = await articles.evaluateAll((items) => items.map((item) => Math.round(item.getBoundingClientRect().top)));
      // At the sidebar breakpoint the available rail can differ between engines.
      const expected =
        columns === 'responsive'
          ? await list.evaluate((node) => {
              const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
              const gap = Number.parseFloat(getComputedStyle(node).columnGap);
              return node.clientWidth >= 39 * rem + gap ? 2 : 1;
            })
          : columns;
      expect(grouping.filter((top) => top === grouping[0])).toHaveLength(layout === 'album' ? expected : 1);
      const faults = await page.locator('[data-post-list] .post-item-card').evaluateAll((items) => {
        const faulty: string[] = [];
        for (const [index, item] of items.entries()) {
          const title = item.querySelector('h2');
          const action = item.querySelector('.post-more')?.getBoundingClientRect();
          const cover = item.querySelector('.post-cover')?.getBoundingClientRect();
          if (!title || !action || !cover) throw new Error('Expected a full post card');
          if (title.clientWidth < 64 || title.scrollWidth > title.clientWidth + 1) faulty.push(`title ${index}`);
          if (action.right > innerWidth || action.left < 0) faulty.push(`action ${index}`);
          const overlaps = (r: DOMRect, b: DOMRect) =>
            Math.min(r.right, b.right) > Math.max(r.left, b.left) + 1 &&
            Math.min(r.bottom, b.bottom) > Math.max(r.top, b.top) + 1;
          for (const node of item.querySelectorAll('.post-title, .post-meta, .post-description, .post-tags')) {
            const box = node.getBoundingClientRect();
            if (overlaps(box, action) || overlaps(box, cover)) faulty.push(node.classList[0] + index);
          }
        }
        return faulty;
      });
      expect(faults, layout).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
    }
  });
}

test('starting in text mode skips lazy post covers while keeping category illustrations', async ({ page }) => {
  // Use a fresh page. WebKit can revalidate images it previously showed in another layout.
  await page.goto('/robots.txt');
  await page.evaluate(() => localStorage.setItem('appearance-reading', JSON.stringify({ cards: 'text', scaleVersion: 2 })));
  const covers = new Set<string>();
  page.on('request', (request) => {
    if (request.url().includes('/img/cover/')) covers.add(request.url());
  });
  await page.goto('/');
  await expect(page.locator('.post-item-card .post-cover').first()).toBeHidden();
  await page.locator('.flip-card').first().scrollIntoViewIfNeeded();
  await expect(page.locator('.flip-card img').first()).toBeVisible();
  // Featured categories reuse the default image pool and stay illustrated.
  const categoryImages = await page
    .locator('.flip-card img')
    .evaluateAll((nodes) => nodes.map((img) => (img as HTMLImageElement).src));
  expect([...covers].filter((src) => !categoryImages.includes(src))).toEqual([]);
});

test('text mode survives navigation and leaves simple weekly lists intact', async ({ page }) => {
  await page.goto('/');
  const panel = await openInterface(page);
  await panel.locator('[data-card-layout="text"]').click();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-reading-cards', 'text');
  const first = page.locator('.post-item-card').first();
  await expect(first.locator('.post-cover')).toBeHidden();
  await first.scrollIntoViewIfNeeded();
  const article = first.locator('.post-title a');
  await article.click();
  await expect(page.locator('article.prose')).toBeVisible();
  await page.goBack();
  await expect(article).toBeVisible();
  await expect(first.locator('.post-cover')).toBeHidden();
  await page.goto('/weekly');
  await expect(page.locator('.post-item-card').first()).toBeVisible();
  await expect(page.locator('[data-post-list]')).toHaveCount(0);
});

for (const width of [390, 1440]) {
  test(`layout changes keep the current title in view at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 760 });
    await page.goto('/');
    const panel = await openInterface(page);
    const title = page.locator('[data-post-list]').last().locator('.post-title').nth(2);
    await page.evaluate(() => document.fonts.ready);
    const top = () => title.evaluate((el) => el.getBoundingClientRect().top);
    await title.evaluate((el) => window.scrollBy({ top: el.getBoundingClientRect().top - 120, behavior: 'instant' }));
    const origin = await top();
    for (const layout of ['text', 'compact', 'album', 'theme']) {
      await panel.locator(`[data-card-layout="${layout}"]`).click();
      await expect(page.locator('html')).toHaveAttribute('data-reading-cards', layout);
      await expect.poll(async () => Math.abs((await top()) - origin), { message: layout }).toBeLessThan(4);
    }
  });
}

test('folding settings keep the panel open, return focus and follow phone breakpoints', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 720 });
  await page.goto('/en/');
  const tools = page.locator('#floating-tools');
  const toggle = page.getByRole('button', { name: 'Toggle toolbar', exact: true });
  const trigger = page.locator('[data-appearance-toggle]');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const panel = await openInterface(page);
  await panel.getByRole('combobox', { name: 'Toolbar', exact: true }).selectOption('mobile');
  await expect(panel).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-reading-toolbar', 'mobile');
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(tools).toBeHidden();
  await page.keyboard.press('Space');
  await expect(trigger).toBeVisible();
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(trigger).toBeHidden();
  await page.setViewportSize({ width: 768, height: 720 });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await page.setViewportSize({ width: 769, height: 720 });
  // Some engines deduct the scrollbar from the media query viewport.
  const narrow = await page.evaluate(() => matchMedia('(max-width: 768px)').matches);
  await expect(toggle).toHaveAttribute('aria-expanded', String(!narrow));
  await page.setViewportSize({ width: 810, height: 720 });
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await openInterface(page);
  await panel.getByRole('combobox', { name: 'Toolbar', exact: true }).selectOption('compact');
  await panel.locator('.appearance-icon').click();
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await page.setViewportSize({ width: 1440, height: 820 });
  await expect(trigger).toBeHidden();
  await toggle.click();
  await openInterface(page);
  await panel.locator('[data-reading-preset="book"]').click();
  await expect(page.locator('html')).toHaveAttribute('data-reading-toolbar', 'compact');
  await panel.locator('.appearance-footer button').click();
  await panel.locator('.appearance-icon').click();
  await expect(trigger).toBeVisible();
  await expect(trigger).toBeFocused();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
});

test('a second tab can fold the toolbar and update a layout without stranding an open panel', async ({ page, context }) => {
  await page.goto('/ja/');
  const panel = await openInterface(page);
  const other = await context.newPage();
  try {
    await other.goto('/robots.txt');
    await other.evaluate(() =>
      localStorage.setItem(
        'appearance-reading',
        JSON.stringify({
          scaleVersion: 2,
          toolbar: 'compact',
          cards: 'album',
          fontSize: 114,
        }),
      ),
    );
    await expect(panel.locator('[data-card-layout="album"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('html')).toHaveAttribute('data-reading-font-size', '114');
    await panel.locator('[data-card-layout="compact"]').click();
    await expect(page.locator('html')).toHaveAttribute('data-reading-toolbar', 'compact');
    await panel.locator('.appearance-icon').click();
    await expect(page.locator('[data-toolbar-toggle]')).toHaveAttribute('aria-expanded', 'false');
    await other.evaluate(() => localStorage.removeItem('appearance-reading'));
    await expect(page.locator('[data-appearance-toggle]')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-reading-cards', 'theme');
  } finally {
    await other.close();
  }
});

test('automatic folds move focus only when a focused tool would disappear', async ({ page, context }) => {
  await page.goto('/en/');
  const trigger = page.locator('[data-appearance-toggle]');
  const toggle = page.locator('[data-toolbar-toggle]');
  const elsewhere = page.locator('#site-header [data-search-trigger]');
  const other = await context.newPage();
  try {
    await other.goto('/robots.txt');
    const change = (toolbar: string) =>
      other.evaluate(
        (toolbar) => localStorage.setItem('appearance-reading', JSON.stringify({ scaleVersion: 2, toolbar })),
        toolbar,
      );
    await trigger.focus();
    await expect(trigger).toBeFocused();
    await change('compact');
    await expect(trigger).toBeHidden();
    await expect(toggle).toBeFocused();
    await change('expanded');
    await expect(trigger).toBeVisible();
    await elsewhere.focus();
    await change('compact');
    await expect(trigger).toBeHidden();
    await expect(elsewhere).toBeFocused();

    await change('mobile');
    await expect(trigger).toBeVisible();
    await trigger.focus();
    await page.setViewportSize({ width: 390, height: 720 });
    await expect(trigger).toBeHidden();
    await expect(toggle).toBeFocused();
  } finally {
    await other.close();
  }
});

test('auto-hide clears both corners over a real title and reveals the tools on reverse scroll or at the bottom', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 720 });
  await page.goto('/en/');
  const panel = await openInterface(page);
  await panel.locator('[data-card-layout="text"]').click();
  await panel.getByRole('combobox', { name: 'Toolbar', exact: true }).selectOption('auto');
  await expect(panel).toBeVisible();
  await page.keyboard.press('Escape');
  const toggle = page.locator('[data-toolbar-toggle]');
  const wake = page.locator('.live2d-wake');
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(wake).toBeVisible();
  await page.evaluate(() => document.fonts.ready);

  // Center a real title under the right edge of the button we just removed from hit testing.
  const link = page.locator('[data-post-list]').last().locator('.post-title a').nth(3);
  await link.evaluate((element) => {
    const title = element.getBoundingClientRect();
    const button = document.querySelector('.live2d-wake')?.getBoundingClientRect();
    if (!button) throw new Error('Missing character wake button');
    window.scrollBy({ top: title.top + title.height / 2 - button.top - button.height / 2, behavior: 'instant' });
  });
  await expect(wake).toHaveCSS('opacity', '0');
  await expect(toggle).toHaveCSS('opacity', '0');
  await expect
    .poll(() =>
      link.evaluate((element) => {
        const wake = document.querySelector('.live2d-wake')?.getBoundingClientRect();
        const toggle = document.querySelector('[data-toolbar-toggle]')?.getBoundingClientRect();
        if (!wake || !toggle) return false;
        const title = document.elementFromPoint(wake.right - 6, wake.top + wake.height / 2);
        const tools = document.elementFromPoint(toggle.left + toggle.width / 2, toggle.top + toggle.height / 2);
        return element.contains(title) && !tools?.closest('[data-floating-group]');
      }),
    )
    .toBe(true);

  await page.evaluate(() => window.scrollBy({ top: -20, behavior: 'instant' }));
  await expect(wake).toHaveCSS('opacity', '1');
  await expect(toggle).toHaveCSS('opacity', '1');
  await page.evaluate(() => window.scrollBy({ top: 120, behavior: 'instant' }));
  await expect(toggle).toHaveCSS('opacity', '0');
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
  await expect(toggle).toHaveCSS('opacity', '1');
  await expect(wake).toHaveCSS('opacity', '1');
});

for (const [frame, distance] of [
  ['compact', 180],
  ['full', 90],
] as const) {
  test(`a taller viewport can reach the end of an article without another scroll (${frame})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 640 });
    await page.addInitScript((frame) => {
      if (window !== window.top) return;
      localStorage.setItem('appearance-reading', JSON.stringify({ scaleVersion: 2, toolbar: 'auto' }));
      localStorage.setItem('appearance-scenery', JSON.stringify({ frame }));
    }, frame);
    await page.goto('/en/post/getting-started');
    const toggle = page.locator('[data-toolbar-toggle]');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('.code-block-wrapper button').first()).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-scene-frame', frame);
    await page.locator('article.prose').evaluate((el) => {
      el.style.minHeight = '2200px';
    });
    // Growing the viewport by 150px adds 90px to a 60dvh cover. Both
    // cases end 30px from the footer without another scroll gesture.
    const measure = () =>
      page.evaluate(() => ({ y: scrollY, remaining: document.documentElement.scrollHeight - innerHeight - scrollY }));
    await page.evaluate(async (distance) => {
      await document.fonts.ready;
      window.scrollTo({ top: document.documentElement.scrollHeight - innerHeight - distance, behavior: 'instant' });
    }, distance);
    await expect(toggle).toHaveCSS('opacity', '0');
    const initial = await measure();
    expect(Math.abs(initial.remaining - distance)).toBeLessThanOrEqual(1);
    await page.setViewportSize({ width: 390, height: 790 });
    await expect(toggle).toHaveCSS('opacity', '1');
    const final = await measure();
    expect(Math.abs(final.remaining - 30)).toBeLessThanOrEqual(1);
    expect(final.y).toBe(initial.y);
  });
}

test('auto-hide respects keyboard focus, the pinned article header and always-visible characters', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 720 });
  await page.addInitScript(() => {
    localStorage.setItem('appearance-reading', JSON.stringify({ scaleVersion: 2, toolbar: 'auto' }));
    localStorage.setItem('live2d-preferences', JSON.stringify({ version: 1, displayPolicy: 'always-visible' }));
  });
  await page.goto('/post/astro-koharu-guide');
  const toggle = page.locator('[data-toolbar-toggle]');
  const wake = page.locator('.live2d-wake');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(wake).toHaveAttribute('data-live2d-policy', 'always-visible');
  const move = () => page.evaluate(() => window.scrollBy({ top: 740, behavior: 'instant' }));
  await move();
  await expect(toggle).toHaveCSS('opacity', '0');
  await expect(wake).toHaveCSS('opacity', '1');
  await move();
  await expect(page.locator('#site-header')).not.toHaveClass(/-translate-y-full/);
  await page.keyboard.press('Tab');
  await toggle.focus();
  await expect(toggle).toHaveCSS('opacity', '1');
  await page.keyboard.press('Space');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await move();
  // A focus tooltip attached to the collapsed button must not intercept
  // the first pointer tap after expanding the vertical stack.
  await expect(page.locator('[data-appearance-toggle]')).toBeVisible();
  await expect(toggle).toHaveAttribute('data-tooltip-interactive', 'false');
  const tools = page.locator('[data-floating-group] button:visible');
  await expect
    .poll(() =>
      tools.evaluateAll(
        (buttons) =>
          buttons.length > 1 &&
          buttons.every((button) => {
            const rect = button.getBoundingClientRect();
            return button.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
          }),
      ),
    )
    .toBe(true);
  await expect(page.locator('body')).not.toHaveAttribute('data-quiet-tools', '');
  const panel = await openInterface(page);
  await panel.getByRole('combobox', { name: '悬浮工具栏' }).selectOption('compact');
  await page.keyboard.press('Escape');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.blur();
  await move();
  await expect(page.locator('body')).not.toHaveAttribute('data-quiet-tools', '');
  await expect(toggle).toHaveCSS('opacity', '1');
});
