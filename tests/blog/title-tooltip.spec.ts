import { expect, test } from '@playwright/test';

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

test('one title hint follows the hovered card and releases its native title on Escape or navigation', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 864 });
  await page.goto('/en/');
  const tip = page.locator('#site-title-tooltip');
  const card = page.locator('.post-item-card').first();
  const time = card.locator('[data-tooltip-placement="top"]');
  const title = await time.getAttribute('title');
  if (!title) throw new Error('The title should survive page load');
  await time.hover();
  await expect(tip).toBeVisible();
  await expect(tip).toHaveText(title);
  await expect(time).toHaveAttribute('title', '');
  await page.keyboard.press('Escape');
  await expect(tip).toHaveCount(0);
  await expect(time).toHaveAttribute('title', title);
  await page.mouse.move(2, 2);
  await time.hover();
  await expect(tip).toBeVisible();
  await card.locator('a:has(h2)').evaluate((link: HTMLAnchorElement) => link.click());
  await expect(page.locator('article.prose')).toBeVisible();
  await expect(tip).toHaveCount(0);
  const copy = page.locator('.site-banner copy-page-link button');
  await copy.hover();
  await expect(tip).toHaveText('Copy link');
  await expect(copy).not.toHaveAttribute('aria-expanded');
});

test('late titles support keyboard focus, plain text and existing descriptions at the viewport edge', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/ja/');
  const title = `星空の記録 <b>notes</b> & ${'月明かり'.repeat(9)}`;
  await page.evaluate((title) => {
    const button = document.createElement('button');
    button.id = 'late-note';
    button.style.cssText = 'position:fixed;inset:auto 2px 2px auto;z-index:9000';
    button.textContent = 'メモ';
    button.title = title;
    button.setAttribute('aria-describedby', 'prior-description');
    document.body.append(button);
  }, title);
  const note = page.locator('#late-note');
  const tip = page.locator('#site-title-tooltip');
  await page.keyboard.press('Tab');
  await note.focus();
  await expect(tip).toBeVisible();
  await expect(tip).toHaveText(title);
  await expect(tip.locator('b')).toHaveCount(0);
  await expect(note).toHaveAttribute('aria-describedby', 'prior-description site-title-tooltip');
  await expect(tip).toBeInViewport({ ratio: 0.99 });
  await note.hover();
  await page.mouse.move(2, 2);
  // Cross the leave delay while keyboard focus remains on the button.
  await page.waitForTimeout(220);
  await expect(note).toBeFocused();
  await expect(tip).toBeVisible();
  await note.evaluate((button) => button.setAttribute('title', '更新'));
  await expect(tip).toHaveText('更新');
  await page.keyboard.press('Escape');
  await expect(note).toBeFocused();
  await expect(note).toHaveAttribute('title', '更新');
  await expect(note).toHaveAttribute('aria-describedby', 'prior-description');
  await expect(tip).toHaveCount(0);
});

test('opening settings in landscape keeps the tabs clear of the focused heading hint', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await page.goto('/en/post/getting-started/');
  const toggle = page.locator('[data-appearance-toggle]');
  await toggle.focus();
  await page.keyboard.press('Enter');
  const panel = page.locator('.appearance-panel');
  const heading = panel.locator('.appearance-heading');
  const banner = panel.getByRole('button', { name: 'Banner', exact: true });
  const tip = page.locator('#site-title-tooltip');
  await expect(heading).toBeFocused();
  await expect(banner).toBeInViewport();
  await expect(tip).toHaveCount(0);
  await heading.hover();
  await expect(tip).toHaveText('Collapse appearance settings');
  await expect(tip).toHaveCSS('pointer-events', 'none');
  await banner.click();
  await expect(panel.locator('.scenery-preview')).toBeVisible();
  await expect(tip).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(toggle).toBeFocused();
  await expect(tip).toHaveCount(0);
});

test('an action can replace or remove its hint while focus stays put', async ({ page }) => {
  await page.goto('/en/');
  await page.evaluate(() => {
    const action = document.createElement('button');
    action.id = 'updating-action';
    action.textContent = 'Copy';
    action.title = 'Copy';
    action.setAttribute('aria-label', 'Copy');
    action.addEventListener('click', () => {
      if (action.title) return;
      if (action.dataset.failed) action.removeAttribute('title');
      else {
        action.dataset.failed = 'true';
        action.title = 'Retry';
      }
    });
    document.body.prepend(action);
  });
  const action = page.locator('#updating-action');
  const tip = page.locator('#site-title-tooltip');
  await page.keyboard.press('Tab');
  await action.focus();
  await expect(tip).toHaveText('Copy');
  await expect(action).not.toHaveAttribute('aria-describedby');
  await page.keyboard.press('Enter');
  await expect(tip).toHaveText('Retry');
  await expect(action).toHaveAttribute('aria-describedby', 'site-title-tooltip');
  await page.keyboard.press('Enter');
  await expect(tip).toHaveCount(0);
  await expect(action).toBeFocused();
  await expect(action).not.toHaveAttribute('aria-describedby');
  await expect(action).not.toHaveAttribute('title');
});
