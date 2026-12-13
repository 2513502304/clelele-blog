import { expect, test } from '@playwright/test';
import { READING_PRESETS } from '../../src/components/theme/reading-presets';

test.beforeEach(async ({ context, page }) => {
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    return url.hostname === '127.0.0.1' && !url.pathname.startsWith('/api/') ? route.continue() : route.abort();
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map((error) => error.message)).toEqual([]);
});

test('layout and color undo restore only their own fields and expire after external changes', async ({ page, context }) => {
  await page.addInitScript(() => {
    if (window !== window.top) return;
    localStorage.setItem('appearance', 'ocean');
    localStorage.setItem(
      'appearance-reading',
      JSON.stringify({
        scaleVersion: 2,
        fontSize: 114,
        font: 'mono',
        corners: 'square',
        transparency: 'solid',
        motion: 'reduced',
      }),
    );
    window.addEventListener('reading-change', () => {
      const root = document.documentElement;
      root.dataset.changeCount = String(Number(root.dataset.changeCount || 0) + 1);
    });
  });
  await page.goto('/post/getting-started');
  const root = page.locator('html');
  const panel = page.locator('.appearance-panel');
  const undo = panel.locator('.appearance-undo');
  await page.locator('[data-appearance-toggle]').click();
  await expect(undo).toBeDisabled();
  await panel.locator('[data-palette-id="camellia"]').click();
  await panel.getByRole('button', { name: '阅读与界面', exact: true }).click();
  await expect(undo).toBeDisabled();
  await panel.getByRole('button', { name: '书卷', exact: true }).click();
  await expect(root).toHaveAttribute('data-change-count', '1');
  await expect(root).toHaveAttribute('data-reading-measure', 'book');
  await expect(root).toHaveAttribute('data-reading-font', 'serif');
  await expect(root).toHaveAttribute('data-reading-sheet', 'paper');
  await expect(root).toHaveAttribute('data-reading-motion', 'reduced');
  await expect(root).toHaveAttribute('data-reading-transparency', 'solid');
  await expect(root).toHaveAttribute('data-reading-corners', 'square');
  await expect(root).toHaveAttribute('data-appearance', 'camellia');
  await panel.getByLabel('界面密度', { exact: true }).selectOption('compact');
  await panel.getByLabel('纸张纹理', { exact: true }).selectOption('grid');
  await expect(panel.locator('[data-reading-preset="book"]')).toHaveAttribute('aria-pressed', 'true');
  await undo.click();
  await expect(undo).toBeDisabled();
  await expect(root).toHaveAttribute('data-reading-font-size', '114');
  await expect(root).toHaveAttribute('data-reading-font', 'mono');
  await expect(root).toHaveAttribute('data-reading-sheet', 'clear');
  await expect(root).toHaveAttribute('data-reading-texture', 'grid');
  await expect(root).toHaveAttribute('data-reading-density', 'compact');
  await panel.getByRole('button', { name: '外观预设', exact: true }).click();
  await undo.click();
  await expect(root).toHaveAttribute('data-appearance', 'ocean');
  await expect(undo).toBeDisabled();
  await panel.locator('[data-palette-id="citrus"]').click();
  await panel.getByRole('button', { name: '阅读与界面', exact: true }).click();
  await panel.locator('[data-reading-preset="journal"]').click();
  await panel.getByLabel('正文字距', { exact: true }).selectOption('normal');
  await expect(undo).toBeDisabled();
  await expect(panel.locator('[data-reading-preset][aria-pressed="true"]')).toHaveCount(0);
  await panel.locator('[data-reading-preset="large"]').click();
  await expect(undo).toBeEnabled();
  const other = await context.newPage();
  await other.goto('/about');
  await other.evaluate(() => {
    localStorage.setItem('appearance-reading', JSON.stringify({ scaleVersion: 2, fontSize: 108 }));
    localStorage.setItem('appearance', 'harbor');
  });
  await expect(root).toHaveAttribute('data-reading-font-size', '108');
  await expect(root).toHaveAttribute('data-appearance', 'harbor');
  await expect(undo).toBeDisabled();
  await panel.getByRole('button', { name: '外观预设', exact: true }).click();
  await expect(undo).toBeDisabled();
  await other.close();
});

test('printed book measures and paper textures are independent and survive reload', async ({ page, browserName }) => {
  await page.setViewportSize({ width: 1512, height: 900 });
  await page.goto('/en/post/getting-started');
  const root = page.locator('html');
  const post = page.locator('article.prose > .custom-content');
  const panel = page.locator('.appearance-panel');
  const paragraph = post.locator(':scope > p').first();
  const before = await post.evaluate((el) => el.clientWidth);
  await page.locator('[data-appearance-toggle]').click();
  await panel.locator('[data-palette-id="porcelain"]').click();
  await panel.getByRole('button', { name: 'Reading & layout' }).click();
  await panel.locator('[data-reading-preset="book"]').click();
  const width = await post.evaluate((el) => {
    const css = getComputedStyle(el);
    return (el.clientWidth - 2 * Number.parseFloat(css.paddingLeft)) / Number.parseFloat(css.fontSize);
  });
  expect(width).toBeCloseTo(42, 1);
  expect(await post.evaluate((el) => el.clientWidth)).toBeLessThan(before);
  await expect(post).toHaveCSS('background-image', /radial-gradient/);
  for (const [texture, css] of [
    ['plain', /^none$/],
    ['dots', /radial-gradient/],
    ['ruled', /linear-gradient/],
    ['grid', /linear-gradient.+linear-gradient/],
  ] as const) {
    await panel.getByLabel('Paper texture', { exact: true }).selectOption(texture);
    await expect(post).toHaveCSS('background-image', css);
    await expect(page.locator('.page-reading-stage')).toHaveCSS('background-image', css);
  }
  await panel.getByLabel('Paragraph gap', { exact: true }).selectOption('open');
  await panel.getByLabel('Letter spacing', { exact: true }).selectOption('wide');
  const spacing = await paragraph.evaluate((el) => {
    const css = getComputedStyle(el);
    return [css.marginTop, css.letterSpacing].map((value) => Number.parseFloat(value) / Number.parseFloat(css.fontSize));
  });
  expect(spacing[0]).toBeCloseTo(1.65);
  expect(spacing[1]).toBeCloseTo(0.08);
  await expect(post.locator('code').first()).toHaveCSS('letter-spacing', 'normal');
  await page.reload();
  await expect(root).toHaveAttribute('data-reading-measure', 'book');
  await expect(root).toHaveAttribute('data-reading-tracking', 'wide');
  await expect(root).toHaveAttribute('data-reading-paragraphs', 'open');
  await expect(post).toHaveCSS('background-image', /linear-gradient.+linear-gradient/);
  await page.emulateMedia({ contrast: 'more' });
  // In Playwright Firefox, matchMedia updates before CSS honors the emulated
  // preference. Load a document under that preference to exercise its styles.
  if (browserName === 'firefox') await page.reload();
  expect(await page.evaluate(() => matchMedia('(prefers-contrast: more)').matches)).toBe(true);
  await expect(post).toHaveCSS('background-image', 'none');
});

for (const locale of ['zh', 'en', 'ja'] as const) {
  test(`all six layouts fit a narrow ${locale} article, keep code scrollable and reset in place`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(`${locale === 'zh' ? '' : `/${locale}`}/post/getting-started`);
    const panel = page.locator('.appearance-panel');
    const post = page.locator('article.prose > .custom-content');
    const root = page.locator('html');
    await page.locator('[data-appearance-toggle]').click();
    await panel.locator('.appearance-tabs button').nth(1).click();
    const reading = panel.locator('[data-reading-preset]');
    await expect(reading).toHaveCount(READING_PRESETS.length);
    for (const preset of READING_PRESETS) {
      const button = panel.getByRole('button', { name: preset[locale], exact: true });
      await button.click();
      await expect(button).toHaveAttribute('aria-pressed', 'true');
      await expect(root).toHaveAttribute('data-reading-font-size', String(preset.layout.fontSize));
      const result = await post.evaluate((el) => {
        const p = el.querySelector('p');
        const pre = el.querySelector('pre');
        return {
          width: el.getBoundingClientRect().right,
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          codeOverflow: pre ? getComputedStyle(pre).overflowX : null,
          font: p && getComputedStyle(p).fontFamily,
        };
      });
      expect(result.width).toBeLessThanOrEqual(320);
      expect(result.overflow, preset.id).toBeLessThanOrEqual(1);
      expect(result.codeOverflow).toMatch(/auto|scroll/);
      if (preset.id === 'book') expect(result.font).toMatch(/Mincho|Serif/);
    }
    await panel.locator('[data-reading-preset="large"]').click();
    await panel.locator('.appearance-footer button').click();
    await expect(panel.locator('[data-reading-preset="daily"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(panel.locator('.appearance-undo')).toBeDisabled();
    await expect(post).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  });
}

for (const width of [390, 1440]) {
  test(`typography, undo and a color change keep a deep section in view at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/post/astro-koharu-guide');
    const panel = page.locator('.appearance-panel');
    const toggle = page.locator('[data-appearance-toggle]');
    await toggle.waitFor();
    const headings = page.locator('article.prose > .custom-content > h2');
    const target = headings.nth(Math.floor((await headings.count()) * 0.6));
    await target.evaluate(async (el) => {
      await document.fonts.ready;
      window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top - 120, behavior: 'instant' });
    });
    const distance = () => target.evaluate((el) => Math.abs(el.getBoundingClientRect().top - 120));
    await expect.poll(distance).toBeLessThan(2);
    await toggle.click();
    await panel.locator('[data-palette-id="porcelain"]').click();
    await expect.poll(distance).toBeLessThan(2);
    await panel.locator('.appearance-tabs button').nth(1).click();
    for (const id of ['book', 'large', 'digest', 'journal', 'tech']) {
      const preset = panel.locator(`[data-reading-preset="${id}"]`);
      await preset.click();
      await expect(preset).toHaveAttribute('aria-pressed', 'true');
      const shifting = await target.evaluate((el) =>
        el
          .closest('article')
          ?.getAnimations({ subtree: true })
          .filter((a): a is CSSTransition => a instanceof CSSTransition)
          .map((a) => a.transitionProperty)
          .filter((key) => /^(font-size|line-height|margin-|padding-block|padding-top|padding-bottom|row-gap)/.test(key)),
      );
      expect(shifting).toEqual([]);
      await expect.poll(distance).toBeLessThan(4);
    }
    await panel.locator('.appearance-undo').click();
    await expect.poll(distance).toBeLessThan(4);
    await panel.getByRole('spinbutton', { name: '字号', exact: true }).fill('130');
    await page.keyboard.press('Escape');
    await expect.poll(distance).toBeLessThan(5);
  });
}

test('Japanese type choices reach quotes and list paragraphs without restyling code, formulas or widgets', async ({ page }) => {
  await page.goto('/ja/post/markdown-features');
  const body = page.locator('article.prose > .custom-content');
  await body.evaluate((el) => {
    const quote = document.createElement('blockquote');
    quote.id = 'nested-text';
    quote.innerHTML = `<p>引用と<strong>強調</strong> <code>abc</code></p>
      <ul><li><p>項目 <em>メモ</em></p></li></ul>
      <div class="not-prose"><p>操作</p></div><div class="katex"><strong>y</strong></div>`;
    el.append(quote);
  });
  const protectedFaces = () =>
    body
      .locator('#nested-text :is(code,.katex strong,.not-prose p)')
      .evaluateAll((els) => els.map((e) => getComputedStyle(e).fontFamily));
  const original = await protectedFaces();
  await page.locator('[data-appearance-toggle]').click();
  await page.locator('.appearance-tabs button').nth(1).click();
  const reading = page.locator('.appearance-panel');
  const runs = body.locator(
    '#nested-text > p, #nested-text > p strong, #nested-text li, #nested-text li p, #nested-text li em',
  );
  await expect(runs).toHaveCount(5);
  for (const [id, face] of [
    ['tech', /Mono/],
    ['book', /Mincho/],
  ] as const) {
    await reading.locator(`[data-reading-preset="${id}"]`).click();
    const fonts = await runs.evaluateAll((els) => els.map((e) => getComputedStyle(e).fontFamily));
    for (const font of fonts) expect(font).toMatch(face);
    expect(new Set(fonts).size).toBe(1);
    expect(await protectedFaces()).toEqual(original);
  }
});

for (const [lang, path, label] of [
  ['zh', '/post/astro-koharu-guide', '章节标题'],
  ['ja', '/ja/post/getting-started', '見出し'],
  ['en', '/en/post/getting-started', 'Section headings'],
] as const) {
  test(`chapter styles preserve wrapped title links at 130% in ${lang}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 738 });
    await page.emulateMedia({ colorScheme: lang === 'en' ? 'dark' : 'light' });
    await page.goto('/robots.txt');
    await page.evaluate(() => {
      localStorage.setItem('appearance', 'porcelain');
      localStorage.setItem('appearance-reading', JSON.stringify({ scaleVersion: 2, fontSize: 130, sheet: 'paper' }));
    });
    await page.goto(path);
    const toggle = page.locator('[data-appearance-toggle]');
    await toggle.waitFor();
    const article = page.locator('article.prose > .custom-content');
    const title = article.locator(':scope > h2').nth(1);
    const anchor = title.locator('a.anchor-link');
    const link = await anchor.getAttribute('href');
    await title.evaluate(async (el) => {
      await document.fonts.ready;
      window.scrollBy({ top: el.getBoundingClientRect().top - 120, behavior: 'instant' });
      // WebKit can hit the old document layer until the first paint after an instant scroll.
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    });
    await toggle.click();
    const panel = page.locator('.appearance-panel');
    await panel.locator('.appearance-tabs button').nth(1).click();
    const group = panel.getByRole('group', { name: label, exact: true });
    await expect(group.locator('[aria-pressed="true"]')).toHaveAttribute('data-chapter-style', 'theme');
    for (const style of ['bookmark', 'marker', 'press', 'plain', 'theme', 'folio']) {
      const button = group.locator(`[data-chapter-style="${style}"]`);
      await button.click();
      await expect(button).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('html')).toHaveAttribute('data-reading-chapter', style);
      const result = await title.evaluate((el) => {
        const headings = el.parentElement?.querySelectorAll(':scope > h2, :scope > h3') ?? [];
        const escaped = [...headings].filter((heading) => {
          const a = heading.querySelector('.anchor-link')?.getBoundingClientRect();
          const box = heading.getBoundingClientRect();
          return a && (a.left < box.left - 1 || a.right > box.right + 1 || a.bottom > box.bottom + 2);
        });
        return {
          labels: getComputedStyle(el, '::before').content,
          accent: getComputedStyle(el, '::after').content,
          top: el.getBoundingClientRect().top,
          escaped: escaped.map((heading) => heading.id),
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      });
      expect(result.escaped, style).toEqual([]);
      expect(result.overflow).toBeLessThanOrEqual(1);
      expect(Math.abs(result.top - 120)).toBeLessThan(5);
      if (style === 'theme') {
        // Gecko returns the attr() expression, while other engines resolve it.
        await expect(title).toHaveAttribute('data-level', 'H2');
        expect(result.labels).toMatch(/H2|attr\(data-level\)/);
      } else {
        expect(result.labels).not.toMatch(/H2|attr\(data-level\)/);
        expect(result.accent).toBe('none');
      }
    }
    await panel.locator('[data-reading-preset="book"]').click();
    await expect(group.locator('[data-chapter-style="folio"]')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await page.reload();
    await expect(title).toHaveCSS('text-align', 'center');
    expect(await anchor.getAttribute('href')).toBe(link);
    await page.keyboard.press('Tab');
    await anchor.focus();
    await expect.poll(() => anchor.locator('span').evaluate((el) => getComputedStyle(el, '::before').opacity)).toBe('1');
    await anchor.press('Enter');
    await expect
      .poll(() => page.evaluate(() => decodeURIComponent(location.hash.slice(1))))
      .toBe(await title.getAttribute('id'));
  });
}
