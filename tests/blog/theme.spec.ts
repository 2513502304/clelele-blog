import { expect, type Page, test } from '@playwright/test';

test.beforeEach(async ({ context }) => {
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    return url.hostname === '127.0.0.1' && !url.pathname.startsWith('/api/') ? route.continue() : route.abort();
  });
});

test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map((error) => error.message)).toEqual([]);
});

async function expectTheme(page: Page, dark: boolean) {
  await expect(page.locator('html')).toHaveAttribute('data-theme', dark ? 'dark' : 'light');
  await expect(page.locator('.theme-toggle')).toHaveAttribute('aria-pressed', String(dark));
}

for (const failure of ['blocked', 'full']) {
  test(`the theme follows the system until changed and survives navigation with ${failure} storage`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    await page.addInitScript((mode) => {
      if (mode === 'blocked') {
        Object.defineProperty(window, 'localStorage', {
          get() {
            throw new DOMException('Storage unavailable', 'SecurityError');
          },
        });
      } else {
        Storage.prototype.setItem = () => {
          throw new DOMException('Storage full', 'QuotaExceededError');
        };
      }
    }, failure);
    await page.goto('/en/post/getting-started');
    await expectTheme(page, true);
    if (failure === 'blocked') {
      await expect(page.getByRole('link', { name: 'View discussions on GitHub' })).toHaveAttribute(
        'href',
        /^https:\/\/github\.com\/[^/]+\/[^/]+\/discussions$/,
      );
    } else {
      await expect(page.locator('giscus-widget')).toHaveCount(1);
    }
    const toggle = page.getByRole('button', { name: 'Dark mode', exact: true });
    await toggle.press('Space');
    await expectTheme(page, false);
    await page
      .locator('#site-header a:visible')
      .filter({ has: page.locator('img') })
      .click();
    await expect(page).toHaveURL(/\/en\/?$/);
    await expectTheme(page, false);
    await page.emulateMedia({ colorScheme: 'light' });
    await page.emulateMedia({ colorScheme: 'dark' });
    await expectTheme(page, false);
    await toggle.press('Enter');
    await expectTheme(page, true);
  });
}

test('storage updates from another tab override the system until the preference is cleared', async ({ context, page }) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.goto('/ja/');
  await expectTheme(page, false);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expectTheme(page, true);
  const other = await context.newPage();
  await other.goto('/');
  await other.evaluate(() => localStorage.setItem('theme', 'light'));
  await expectTheme(page, false);
  await other.evaluate(() => localStorage.removeItem('theme'));
  await expectTheme(page, true);
  await other.close();
  await page.getByRole('button', { name: 'ダークモード', exact: true }).click();
  await expectTheme(page, false);
  await page.reload();
  await expectTheme(page, false);
});

test('reader and system motion preferences both disable snapshots and icon animation', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.goto('/');
  const button = page.getByRole('button', { name: '深色模式', exact: true });
  await page.evaluate(() => {
    document.startViewTransition = () => {
      document.documentElement.setAttribute('data-snapshot', 'requested');
      throw new Error('Unexpected snapshot');
    };
  });
  await button.click();
  await expectTheme(page, true);
  await expect(button.locator('.toggle-indicator')).toHaveCSS('transition-duration', '0s');

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(() => {
    document.documentElement.dataset.readingMotion = 'reduced';
  });
  await button.click();
  await expectTheme(page, false);
  await expect(button.locator('.toggle-indicator')).toHaveCSS('transition-duration', '0s');
  await expect(page.locator('html')).not.toHaveAttribute('data-snapshot');
});

test('failed or interrupted snapshots always commit the latest selection and release the overlay', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
  await page.goto('/');
  const root = page.locator('html');
  const button = page.getByRole('button', { name: '深色模式', exact: true });
  await page.evaluate(() => {
    let attempts = 0;
    Object.defineProperty(document, 'startViewTransition', {
      value: (apply: () => void) => {
        attempts++;
        if (attempts === 1) throw new Error('Snapshot unavailable');
        if (attempts === 2) return { finished: Promise.reject(new Error('Interrupted')), skipTransition() {} };
        // Delay the first of two toggles until after the second one has already settled.
        if (attempts === 3) {
          window.addEventListener('release-snapshot', apply, { once: true });
          return { finished: new Promise(() => {}), skipTransition() {} };
        }
        apply();
        return { finished: Promise.resolve(), skipTransition() {} };
      },
    });
  });
  await button.click();
  await expectTheme(page, true);
  await expect(root).not.toHaveClass(/appearance-(transition|updated)|theme-transition/);
  await button.click();
  await expectTheme(page, false);
  await button.click();
  await expect(root).toHaveClass(/theme-transition/);
  await button.click();
  await page.evaluate(() => window.dispatchEvent(new Event('release-snapshot')));
  await expectTheme(page, false);
  await expect(root).not.toHaveClass(/appearance-(transition|updated)|theme-transition/);
  expect(await page.evaluate(() => localStorage.getItem('theme'))).toBe('light');
});

test('the live toggle receives a second pointer click during the horizontal reveal', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
  await page.goto('/');
  const toggle = page.getByRole('button', { name: '深色模式', exact: true });
  await toggle.click();
  await expectTheme(page, true);
  // Freeze the actual snapshot so a click cannot pass just because the animation has finished.
  await page.waitForFunction(() => {
    const sweep = document.getAnimations().find((a) => a instanceof CSSAnimation && a.animationName === 'gradient-sweep');
    if (!sweep) return false;
    sweep.pause();
    sweep.currentTime = 200;
    return true;
  });
  const bounds = await toggle.boundingBox();
  if (!bounds) throw new Error('Missing theme button');
  await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await expectTheme(page, false);
  await expect(page.locator('html')).not.toHaveClass(/appearance-(transition|updated)|theme-transition/);
});

test('a full quota keeps newer palette and reading choices across Astro swaps without claiming they were saved', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    if (window !== window.top) return;
    localStorage.setItem('appearance', 'sage');
    localStorage.setItem('appearance-reading', JSON.stringify({ scaleVersion: 2, fontSize: 96 }));
    Storage.prototype.setItem = () => {
      throw new DOMException('Storage full', 'QuotaExceededError');
    };
  });
  await page.goto('/post/getting-started');
  const root = page.locator('html');
  await expect(root).toHaveAttribute('data-appearance', 'sage');
  const open = page.getByRole('button', { name: '主题与阅读', exact: true });
  await open.click();
  await page.getByRole('button', { name: '纸上画廊', exact: true }).click();
  await page.getByRole('button', { name: '阅读与界面', exact: true }).click();
  await page.getByRole('spinbutton', { name: '字号', exact: true }).fill('115');
  await expect(page.locator('.appearance-footer')).toContainText('部分设置仅本次生效');
  await page.getByRole('button', { name: '关闭主题设置' }).click();
  await page
    .locator('#site-header a:visible')
    .filter({ has: page.locator('img') })
    .click();
  await expect(page).toHaveURL(/:\d+\/$/);
  await expect(root).toHaveAttribute('data-appearance', 'paper');
  await expect(root).toHaveAttribute('data-reading-font-size', '115');
  await open.click();
  await expect(page.locator('.appearance-footer')).toContainText('部分设置仅本次生效');
  expect(await page.evaluate(() => localStorage.getItem('appearance'))).toBe('sage');
});
