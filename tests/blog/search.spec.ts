import { expect, type Page, test } from '@playwright/test';

// Dev servers may not have a production index. Keep timing and failure tests independent of published posts.
const engine = `
  export async function search(term) {
    const lang = document.documentElement.lang;
    if (term === 'late') await new Promise(resolve => window.finishLateSearch = resolve);
    const length = term === 'nothing' ? 0 : ['results', 'pending'].includes(term) ? 8 : 1;
    return { results: Array.from({ length }, (_, index) => ({
      id: term + index,
      data: async () => {
        if (term === 'pending' && index === 5) await new Promise(resolve => window.finishNextPage = resolve);
        return {
          url: (lang === 'en' ? '/en' : lang === 'ja' ? '/ja' : '') + '/post/getting-started/#part-' + index,
          meta: { title: term + ' ' + (index + 1) },
          excerpt: 'A <mark>match</mark> with <em>literal text</em>'
        };
      }
    })) };
  }
`;

async function openSearch(page: Page, path = '/') {
  await page.goto(path);
  const trigger = page.locator('#site-header').getByRole('button', { name: /^(Search|搜索|検索)$/ });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: /^(Search this site|搜索本站|このサイトを検索)$/ });
  const field = dialog.getByRole('searchbox');
  await expect(field).toBeFocused();
  return { trigger, dialog, field };
}

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', (route) => route.abort());
  await page.route('**/pagefind/pagefind.js*', (route) => route.fulfill({ contentType: 'text/javascript', body: engine }));
});

test('quick links work before loading Pagefind and native focus stays inside the dialog', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/pagefind/')) requests.push(request.url());
  });
  const { dialog, trigger, field } = await openSearch(page, '/en/');
  const weekly = dialog.getByRole('link', { name: 'Weekly' });
  const gallery = dialog.getByRole('link', { name: 'Style Gallery' });
  await expect(gallery).toHaveAttribute('href', '/en/image-style-prompt-gallery');
  await field.press('Shift+Tab');
  await expect(gallery).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(field).toBeFocused();
  await field.press('ArrowDown');
  await expect(weekly).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(field).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  // A focused tooltip can own the title. The advertised shortcut stays on the button.
  await expect(trigger).toHaveAttribute('aria-keyshortcuts', /^(Meta|Control)\+K$/);
  const shortcut = (await trigger.getAttribute('aria-keyshortcuts')) === 'Meta+K' ? 'Meta+k' : 'Control+k';
  const origin = page.locator('#site-header a:visible').first();
  await origin.focus();
  await page.keyboard.press(shortcut);
  await expect(field).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(origin).toBeFocused();
  await page.keyboard.press(shortcut);
  await expect(field).toBeFocused();
  expect(requests).toEqual([]);
  await field.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/en\/weekly\/?$/);
  await expect(dialog).toBeHidden();
  await expect(page.locator('html')).not.toHaveCSS('overflow', 'hidden');
});

test('composition, late responses and keyboard pagination preserve the current query', async ({ page }) => {
  const { dialog, field } = await openSearch(page);
  await field.dispatchEvent('compositionstart');
  await field.fill('手办');
  await field.dispatchEvent('keydown', { key: 'ArrowDown', isComposing: true });
  await field.dispatchEvent('keydown', { key: 'Enter', isComposing: true });
  await field.dispatchEvent('keydown', { key: 'Escape', isComposing: true });
  await expect(field).toBeFocused();
  await field.dispatchEvent('compositionend');
  await expect(dialog.getByRole('link', { name: '手办收藏' })).toHaveAttribute('href', '/hpoi');
  await field.fill('late');
  await page.waitForFunction(() => 'finishLateSearch' in window);
  await field.fill('results');
  const hits = dialog.locator('.search-article');
  await expect(hits).toHaveCount(5);
  await page.evaluate(() => Reflect.get(window, 'finishLateSearch')());
  await expect(hits.first()).toContainText('results 1');
  await expect(hits.first().locator('mark')).toHaveText('match');
  await expect(hits.first().locator('em')).toHaveCount(0);
  await expect(hits.first()).toContainText('<em>literal text</em>');
  await dialog.getByRole('button', { name: '加载更多结果' }).press('Enter');
  await expect(hits).toHaveCount(8);
  await expect(hits.nth(5)).toBeFocused();
  await dialog.getByRole('button', { name: '清空' }).click();
  await expect(field).toBeFocused();
  await field.fill('nothing');
  await expect(dialog).toContainText('没有找到相关文章');
  await expect(hits).toHaveCount(0);
});

test('a failed index leaves working destinations and can be retried without reloading', async ({ page }) => {
  await page.route('**/pagefind/pagefind.js*', (route) => route.abort(), { times: 1 });
  const { dialog, field } = await openSearch(page, '/ja/');
  await field.fill('hpoi');
  await expect(dialog.getByRole('link', { name: 'フィギュア収集' })).toHaveAttribute('href', '/ja/hpoi');
  await dialog.getByRole('button', { name: '再試行' }).click();
  const result = dialog.locator('.search-article');
  await expect(result).toHaveAttribute('href', /\/ja\/post\/getting-started\/#part-0$/);
  await field.fill('next question');
  await expect(result).toContainText('next question 1');
  await result.click();
  await expect(page).toHaveURL(/\/ja\/post\/getting-started\/?#part-0$/);
  await expect(dialog).toBeHidden();
});

test('a short phone viewport scrolls results while the field and the page stay still', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { dialog, field } = await openSearch(page);
  await field.fill('results');
  await expect(dialog.locator('.search-article')).toHaveCount(5);
  await page.setViewportSize({ width: 360, height: 348 });
  await expect(dialog).toHaveCSS('transition-duration', '0s');
  await expect.poll(async () => (await dialog.boundingBox())?.height).toBeLessThan(348);
  const top = (await field.boundingBox())?.y;
  const list = dialog.locator('#site-search-results');
  await list.evaluate((node) => {
    node.scrollTop = node.scrollHeight;
  });
  await expect(dialog.getByRole('button', { name: '加载更多结果' })).toBeInViewport({ ratio: 0.99 });
  expect((await field.boundingBox())?.y).toBe(top);
  const start = await page.evaluate(() => window.scrollY);
  await page.mouse.move(3, 90);
  await page.mouse.wheel(0, 650);
  await expect(page.locator('html')).toHaveCSS('overflow', 'hidden');
  expect(await page.evaluate(() => window.scrollY)).toBe(start);
  await page.mouse.click(3, 90);
  await expect(dialog).toBeHidden();
  await expect(page.locator('html')).not.toHaveCSS('overflow', 'hidden');
});

test('late pagination keeps focus when the reader moves back to the field', async ({ page }) => {
  const { dialog, field } = await openSearch(page);
  await field.fill('pending');
  const more = dialog.getByRole('button', { name: '加载更多结果' });
  await more.press('Enter');
  await page.waitForFunction(() => 'finishNextPage' in window);
  await field.focus();
  await page.evaluate(() => Reflect.get(window, 'finishNextPage')());
  await expect(dialog.locator('.search-article')).toHaveCount(8);
  await expect(field).toBeFocused();
});

for (const cancel of [false, true]) {
  test(`a first tap before header hydration is ${cancel ? 'canceled by Escape' : 'honored exactly once'}`, async ({ page }) => {
    let resume!: () => void;
    const ready = new Promise<void>((resolve) => {
      resume = resolve;
    });
    await page.route(/\/Navigator\.(?:tsx|[^/]+\.js)(?:\?|$)/, async (route) => {
      await ready;
      await route.continue();
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/en/', { waitUntil: 'domcontentloaded' });
    const header = page.locator('#site-header');
    const trigger = header.getByRole('button', { name: 'Search', exact: true });
    // Opening a modal removes the header from the accessibility tree. Inspect hydration independently.
    const island = header.locator('astro-island:has([data-search-trigger])');
    try {
      await expect(island).toHaveAttribute('ssr');
      await trigger.click();
      await expect(header).toHaveAttribute('data-pending-search');
      if (cancel) await page.keyboard.press('Escape');
    } finally {
      resume();
    }
    await expect(island).not.toHaveAttribute('ssr');
    await expect(header).not.toHaveAttribute('data-pending-search');
    if (cancel) {
      await expect(page.getByRole('dialog', { name: 'Search this site' })).toHaveCount(0);
      await trigger.click();
    }
    await expect(page.getByRole('searchbox')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Search this site' })).toHaveCount(0);
    await expect(page.locator('#mobile-drawer')).toHaveJSProperty('inert', true);
    await expect(trigger).toBeFocused();
  });
}
