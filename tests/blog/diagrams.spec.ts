import { expect, type Page, test } from '@playwright/test';
import { encryptContent } from '../../src/lib/crypto/encrypt';

// Vite serves mermaid.js in development and a hashed mermaid.core chunk in production.
const mermaidModule = /\/mermaid(?:\.core)?(?:\.[\w-]+)?\.js(?:\?|$)/;

test.beforeEach(async ({ page }) => {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    return url.hostname === '127.0.0.1' && !url.pathname.startsWith('/api/') ? route.continue() : route.abort();
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        async writeText(value: string) {
          Reflect.set(window, 'diagramCopy', value);
        },
      },
    });
  });
});

test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map((error) => error.message)).toEqual([]);
});

function watchEngine(page: Page) {
  const scripts: string[] = [];
  page.on('request', (request) => {
    if (request.resourceType() === 'script' && mermaidModule.test(request.url())) scripts.push(request.url());
  });
  return scripts;
}

test('offscreen diagrams keep their source and open the current graphic after theme changes', async ({ page }) => {
  const requests = watchEngine(page);
  await page.goto('/post/astro-koharu-guide');
  const flow = page.locator('.mermaid-wrapper');
  const chart = page.locator('.infographic-wrapper');
  await expect(flow).toHaveCount(1);
  await expect(chart.locator('.infographic-container')).toBeEmpty();
  await expect(flow.locator('pre')).toContainText('flowchart LR');
  expect(requests).toHaveLength(0);

  for (const [block, source, selector] of [
    [flow, 'flowchart LR', 'pre.mermaid svg'],
    [chart, 'infographic ', '.infographic-container svg'],
  ] as const) {
    await block.scrollIntoViewIfNeeded();
    const svg = block.locator(selector).first();
    await expect(svg).toBeVisible();
    const original = await svg.elementHandle();
    await block.getByRole('button', { name: '查看源码' }).click();
    await expect(block.locator('pre:visible')).toContainText(source);
    await page.locator('.theme-toggle').press('Space');
    await expect.poll(() => original?.evaluate((node) => node.isConnected)).toBe(false);
    await expect(block.locator('pre:visible')).toContainText(source);
    await block.getByRole('button', { name: '复制', exact: true }).click();
    await expect.poll(() => page.evaluate(() => Reflect.get(window, 'diagramCopy'))).toContain(source);
    await block.getByRole('button', { name: '全屏查看' }).last().click();
    const dialog = page.getByRole('dialog', { name: '全屏查看' });
    await expect(dialog.locator('.mermaid-svg-container svg, .infographic-svg-container svg').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await block.getByRole('button', { name: '查看渲染结果' }).click();
    await expect(svg).toBeVisible();
    const size = await svg.evaluate((node) => node.getBoundingClientRect().height);
    expect(size).toBeGreaterThan(24);
  }
  expect(requests).toHaveLength(1);
});

for (const width of [390, 1440]) {
  test(`a delayed diagram above a chapter keeps the reading line at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    let release = () => {};
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    let requested = false;
    await page.route(mermaidModule, async (route) => {
      requested = true;
      await pending;
      await route.continue();
    });
    const heading = page.locator('article.prose > .custom-content > h2').filter({ hasText: '文本样式' });
    const top = () => heading.evaluate((el) => Math.round(el.getBoundingClientRect().top));
    try {
      await page.goto('/post/markdown-features');
      await expect(page.locator('.mermaid-wrapper')).toHaveCount(3);
      expect(requested).toBe(false);
      await heading.evaluate(async (el) => {
        await document.fonts.ready;
        window.scrollBy({ top: el.getBoundingClientRect().top - 120, behavior: 'instant' });
      });
      await expect.poll(() => requested).toBe(true);
      expect(Math.abs((await top()) - 120)).toBeLessThan(3);
    } finally {
      release();
    }
    await expect(page.locator('pre.mermaid[data-processed="true"] > svg')).toHaveCount(3);
    expect(Math.abs((await top()) - 120)).toBeLessThan(4);
  });
}

test('a direct link keeps its chapter in place when the toolbar island arrives last', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 844 });
  let release = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/\/ContentEnhancer\./, async (route) => {
    await pending;
    await route.continue();
  });
  const heading = page.locator('#文本样式');
  const top = () => heading.evaluate((el) => Math.round(el.getBoundingClientRect().top));
  let before = 0;
  try {
    await page.goto('/post/markdown-features#文本样式', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('pre.mermaid > svg')).toHaveCount(3);
    await expect(page.locator('.mermaid-wrapper')).toHaveCount(0);
    before = await top();
    const margin = await heading.evaluate((el) => Number.parseFloat(getComputedStyle(el).scrollMarginTop));
    expect(Math.abs(before - margin)).toBeLessThan(3);
  } finally {
    release();
  }
  await expect(page.locator('.mermaid-wrapper').getByRole('button', { name: '查看源码' })).toHaveCount(3);
  await page.evaluate(async () => {
    await document.fonts.ready;
    // A native follow-up scroll can land after the portal's layout effect.
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  expect(Math.abs((await top()) - before)).toBeLessThan(4);
});

test('a late page load leaves readers who scrolled away from a fragment alone', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 844 });
  let release = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/site-assets/posts*', async (route) => {
    await pending;
    await route.abort();
  });
  const heading = page.locator('#文本样式');
  try {
    await page.goto('/post/markdown-features#文本样式', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('pre.mermaid > svg')).toHaveCount(3);
    await heading.evaluate((el) => {
      window.scrollBy({ top: el.getBoundingClientRect().top + 130, behavior: 'instant' });
    });
    expect(await page.evaluate(() => document.readyState)).toBe('interactive');
  } finally {
    release();
  }
  await page.waitForLoadState('load');
  await expect(page.locator('.mermaid-wrapper button').first()).toBeAttached();
  await page.evaluate(() => document.fonts.ready);
  const top = await heading.evaluate((el) => el.getBoundingClientRect().top);
  expect(Math.abs(top + 130)).toBeLessThan(4);
});

test('printing before scrolling to the infographic keeps the original contents', async ({ page }) => {
  await page.goto('/post/astro-koharu-guide');
  const chart = page.locator('.infographic-wrapper');
  await expect(chart.locator('.infographic-container')).toBeEmpty();
  await expect(chart.locator('pre')).toBeHidden();
  await page.emulateMedia({ media: 'print' });
  await expect(chart.locator('pre')).toBeVisible();
  await expect(chart.locator('pre')).toContainText('infographic ');
  await expect(chart.locator('.infographic-container')).toBeHidden();
  await expect(chart.getByRole('button')).toHaveCount(0);
  await page.emulateMedia({ media: 'screen' });
  await expect(chart.locator('pre')).toBeHidden();
  await expect(chart.locator('.infographic-container')).toBeVisible();
});

test('partial content refresh keeps existing tools and prepares only the new blocks', async ({ page }) => {
  await page.goto('/post/astro-koharu-guide');
  const original = page.locator('.mermaid-wrapper').first();
  await original.scrollIntoViewIfNeeded();
  await expect(original.locator('pre.mermaid > svg')).toBeVisible();
  const source = original.getByRole('button', { name: '查看源码' });
  await source.click();
  await original.evaluate((el) => {
    const pre = document.createElement('pre');
    const code = document.createElement('code');
    code.className = 'language-mermaid';
    code.textContent = 'flowchart LR\n  A --> B';
    pre.append(code);
    el.after(pre);
    document.dispatchEvent(new Event('content:decrypted'));
  });
  await expect(page.locator('.mermaid-wrapper')).toHaveCount(2);
  await expect(page.locator('.mermaid-wrapper').last().locator('pre.mermaid > svg')).toBeVisible();
  await expect(original.locator('.mermaid-source')).toContainText('flowchart LR');
  await original.getByRole('button', { name: '查看渲染结果' }).click();
  await expect(original.locator('pre.mermaid > svg')).toBeVisible();
  await expect(source).toHaveCount(1);

  // Removing an earlier sibling should leave the next portal and its state intact.
  const added = page.locator('.mermaid-wrapper').last();
  await added.getByRole('button', { name: '查看源码' }).click();
  const mount = await original.locator('.mermaid-wrapper-toolbar-mount').elementHandle();
  // A text-only replacement has nothing new to mount.
  await original.evaluate((element) => {
    element.replaceWith(document.createElement('p'));
    document.dispatchEvent(new Event('content:decrypted'));
  });
  await expect.poll(() => mount?.evaluate((element) => element.childElementCount)).toBe(0);
  await expect(page.locator('.mermaid-wrapper')).toHaveCount(1);
  await expect(added.locator('.mermaid-source')).toContainText('A --> B');
});

test('unlocking an inline block prepares its diagram and keeps the tools after a theme change', async ({ page }) => {
  await page.goto('/en/post/getting-started');
  await expect(page.locator('.code-block-wrapper').first()).toBeVisible();
  const sample = await encryptContent('<pre><code class="language-mermaid">flowchart LR\n A --> B</code></pre>', 'demo');
  await page.locator('article.prose > .custom-content').evaluate((article, data) => {
    const fixture = document.createElement('div');
    fixture.className = 'encrypted-block';
    Object.assign(fixture.dataset, data);
    article.prepend(fixture);
    document.dispatchEvent(new Event('content:decrypted'));
  }, sample);
  const block = page.locator('.encrypted-block');
  const input = block.locator('.encrypted-block-input');
  await input.fill('demo');
  await input.press('Enter');
  const graphic = block.locator('pre.mermaid > svg');
  await expect(graphic).toBeVisible();
  const first = await graphic.elementHandle();
  await page.locator('.theme-toggle').press('Space');
  await expect.poll(() => first?.evaluate((el) => el.isConnected)).toBe(false);
  await expect(graphic).toBeVisible();
  await expect(block.locator('.mermaid-wrapper')).toHaveCount(1);
  await expect(block.locator('.mermaid-wrapper-toolbar-mount button').first()).toBeVisible();
});

test('a raw infographic with an empty code element displays and copies the surrounding source', async ({ page }) => {
  await page.goto('/post/astro-koharu-guide');
  const original = page.locator('.infographic-wrapper').first();
  const source = (await original.locator('pre').innerText()).trim();
  await original.evaluate((block, text) => {
    const raw = document.createElement('pre');
    raw.append(document.createElement('code'), text);
    block.after(raw);
    document.dispatchEvent(new Event('content:decrypted'));
  }, source);
  await expect(page.locator('.infographic-wrapper')).toHaveCount(2);
  const copy = page.locator('.infographic-wrapper').last();
  await copy.scrollIntoViewIfNeeded();
  await expect(copy.locator('.infographic-container svg').first()).toBeVisible();
  await copy.getByRole('button', { name: '复制', exact: true }).click();
  await expect.poll(() => page.evaluate(() => Reflect.get(window, 'diagramCopy'))).toBe(source);
});

async function followLink(page: Page, path: string) {
  await page.evaluate((href) => {
    const link = document.createElement('a');
    link.href = href;
    document.body.append(link);
    link.click();
  }, path);
  await page.waitForURL(path);
}

test('leaving during the first download discards a stale render and reuses the engine on return', async ({ page }) => {
  const requests = watchEngine(page);
  let release = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(mermaidModule, async (route) => {
    await pending;
    await route.continue();
  });
  await page.goto('/');
  await page.locator('[data-appearance-toggle]').waitFor();
  await page.evaluate(() => Reflect.set(window, 'sameDocument', true));
  await followLink(page, '/post/markdown-features');
  const first = page.locator('.mermaid-wrapper').first();
  await expect(first).toBeAttached();
  expect(await page.evaluate(() => Reflect.get(window, 'sameDocument'))).toBe(true);
  expect(requests).toHaveLength(0);
  const previous = await first.locator('pre').elementHandle();
  try {
    await first.scrollIntoViewIfNeeded();
    await expect.poll(() => requests.length).toBe(1);
    await followLink(page, '/');
    await expect(first).toHaveCount(0);
  } finally {
    release();
  }
  await followLink(page, '/post/markdown-features');
  await first.scrollIntoViewIfNeeded();
  await expect(first.locator('pre.mermaid > svg')).toBeVisible();
  expect(requests).toHaveLength(1);
  expect(await previous?.evaluate((node) => [node.isConnected, node.querySelector('svg') === null])).toEqual([false, true]);
});

test('if the module fails, readers can still inspect and copy the original diagram', async ({ page }) => {
  await page.route(mermaidModule, (route) => route.abort());
  await page.goto('/post/astro-koharu-guide');
  const block = page.locator('.mermaid-wrapper');
  await block.scrollIntoViewIfNeeded();
  await expect(block).toContainText('图表加载失败，已显示源码');
  await expect(block.locator('pre')).toContainText('flowchart LR');
  await expect(block.getByRole('button', { name: '全屏查看' })).toHaveCount(0);
  await block.getByRole('button', { name: '复制', exact: true }).click();
  await expect.poll(() => page.evaluate(() => Reflect.get(window, 'diagramCopy'))).toContain('flowchart LR');
});
