import { expect, type Page, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/**', (route) => route.abort());
  await page.addInitScript(() => {
    const active = new Set<IntersectionObserver>();
    const { observe, disconnect } = IntersectionObserver.prototype;
    IntersectionObserver.prototype.observe = function (target) {
      if (target.matches('article :is(h1,h2,h3,h4,h5,h6)')) active.add(this);
      observe.call(this, target);
    };
    IntersectionObserver.prototype.disconnect = function () {
      active.delete(this);
      disconnect.call(this);
    };
    Object.defineProperty(window, 'headingObserverCount', { get: () => active.size });
  });
});

function observers(page: Page) {
  return expect.poll(() => page.evaluate(() => Reflect.get(window, 'headingObserverCount')), { timeout: 4000 });
}

test('a short chapter stays legible between the phone controls at 320px and 130% text', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.addInitScript(() => {
    if (window !== window.top) return;
    localStorage.setItem('appearance-reading', JSON.stringify({ scaleVersion: 2, fontSize: 130 }));
  });
  await page.goto('/post/astro-koharu-guide', { waitUntil: 'domcontentloaded' });
  await page.locator('.code-block-wrapper button').first().waitFor({ state: 'attached' });
  const heading = page.locator('.custom-content h3').filter({ hasText: '项目简介' }).first();
  await heading.evaluate((el) => scrollBy({ top: el.getBoundingClientRect().top - 76, behavior: 'instant' }));
  const outline = page.getByRole('button', { name: '展开目录' });
  await expect(outline).toHaveAccessibleDescription('项目简介');
  const title = outline.locator('span').filter({ hasText: '项目简介' });
  await expect.poll(() => title.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  const bounds = await outline.evaluate((el) => {
    const button = el.getBoundingClientRect();
    const menu = document.querySelector('#mobile-menu-container button')?.getBoundingClientRect();
    const search = [...document.querySelectorAll('#site-header button')].find(
      (item) => item !== el && item.getBoundingClientRect().width,
    );
    return [menu && menu.right <= button.left, search && search.getBoundingClientRect().left >= button.right];
  });
  expect(bounds).toEqual([true, true]);
  await outline.click();
  await expect(outline).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(outline).toHaveAttribute('aria-expanded', 'false');
});

test('only visible navigation tracks the article, including while the phone drawer is open', async ({ page }) => {
  await page.goto('/post/astro-koharu-guide');
  await observers(page).toBe(1);
  await page.locator('main').getByRole('button', { name: '站点概览' }).click();
  await observers(page).toBe(0);
  await page.setViewportSize({ width: 390, height: 600 });
  await observers(page).toBe(1);
  await page.locator('#mobile-menu-container button').click();
  const drawer = page.locator('#mobile-drawer');
  await drawer.getByRole('button', { name: '系列文章' }).click();
  await observers(page).toBe(1);
  await drawer.getByRole('button', { name: '文章目录' }).click();
  await expect(drawer.locator('a.heading-link').first()).toBeVisible();
  await observers(page).toBe(1);
  await page.keyboard.press('Escape');
  await observers(page).toBe(1);
});

test('the same phone outline keeps its scroll position when closed or switched away', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 420 });
  await page.goto('/post/astro-koharu-guide');
  const menu = page.locator('#mobile-menu-container button');
  const drawer = page.locator('#mobile-drawer');
  const list = drawer.locator('.toc-container');
  await menu.click();
  await expect(list.locator('a').first()).toBeVisible();
  const top = await list.evaluate((el) => {
    el.scrollTop = 156;
    return el.scrollTop;
  });
  expect(top).toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveJSProperty('inert', true);
  await menu.click();
  await expect(list).toHaveJSProperty('scrollTop', top, { timeout: 3000 });
  await drawer.getByRole('button', { name: '系列文章' }).click();
  await drawer.getByRole('button', { name: '文章目录' }).click();
  await expect(list).toHaveJSProperty('scrollTop', top);
});

test('inactive Shoka panels cannot take over the outline or phone title', async ({ page }) => {
  await page.goto('/post/astro-koharu-guide');
  const outline = page.locator('main .toc-container');
  await expect(outline).toBeVisible();
  await page.evaluate(() => {
    const content = document.querySelector('article .custom-content') ?? document.querySelector('article');
    if (!content) throw new Error('Missing article');
    content.innerHTML = `
      <div class="tab-group" data-tab-group="example">
        <button class="tab-header" role="tab" data-tab-group="example" data-tab-index="0">First</button>
        <button class="tab-header" role="tab" data-tab-group="example" data-tab-index="1">Second</button>
        <div class="tab-panel active" data-tab-index="0"><h2 id="first">First heading</h2></div>
        <div class="tab-panel" data-tab-index="1"><h2 id="second">Second heading</h2></div>
      </div>
      <div style="display:none"><h2 id="hidden">Hidden heading</h2></div>
      <div style="height:1800px"></div>`;
    document.dispatchEvent(new Event('content:decrypted'));
  });
  await expect(outline.locator('a[href="#first"]')).toBeVisible();
  await expect(outline.locator('a[aria-current]')).toHaveCount(0, { timeout: 3000 });
  await page.evaluate(() => {
    const heading = document.getElementById('first');
    window.scrollBy({ top: (heading?.getBoundingClientRect().top ?? 0) + 200, behavior: 'instant' });
  });
  await expect(outline.locator('a[aria-current]')).toHaveAttribute('href', '#first', { timeout: 3000 });
  // Change the tab above the viewport. Neither panel intersects the viewport during this switch.
  await page.getByRole('tab', { name: 'Second' }).evaluate((tab) => (tab as HTMLButtonElement).click());
  await expect(outline.locator('a[aria-current]')).toHaveAttribute('href', '#second', { timeout: 3000 });
  await page.setViewportSize({ width: 390, height: 600 });
  await expect(page.locator('#site-header')).toContainText('Second heading');
  // The tree and its active identifier can change in adjacent frames.
  // Alternate quickly so a queued logo transition cannot replace the title.
  const chapter = page.locator('#site-header').getByRole('button', { name: '展开目录' });
  for (const name of ['First', 'Second', 'First']) {
    await page.getByRole('tab', { name }).evaluate((tab) => (tab as HTMLButtonElement).click());
    await expect(chapter).toContainText(`${name} heading`, { timeout: 3000 });
    await expect(chapter).toHaveAccessibleDescription(`${name} heading`);
  }
  const progress = chapter.locator('[role="progressbar"]');
  await expect(progress).toHaveAccessibleName('阅读进度');
  await expect.poll(async () => Number(await progress.getAttribute('aria-valuenow'))).toBeGreaterThan(0);
  await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
  await expect(progress).toHaveAttribute('aria-valuenow', '100');
});
