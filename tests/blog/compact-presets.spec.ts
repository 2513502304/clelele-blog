import { expect, type Page, test } from '@playwright/test';
import { APPEARANCE_SETS } from '../../src/components/theme/appearance-sets';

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

async function collapse(page: Page, tab = 0) {
  await page.locator('[data-appearance-toggle]').click();
  const panel = page.locator('.appearance-panel');
  if (tab) await panel.locator('.appearance-tabs button').nth(tab).click();
  await panel.locator('.appearance-heading').click();
  await expect(panel.locator('#appearance-options')).toHaveAttribute('inert', '');
  await expect.poll(() => panel.evaluate((el) => el.getBoundingClientRect().height)).toBeLessThan(100);
  return panel;
}

function settings(page: Page) {
  return page
    .locator('html')
    .evaluate((el) =>
      Object.fromEntries(Object.entries(el.dataset).filter(([key]) => /^(reading|appearance|scene)/.test(key))),
    );
}

for (const lang of ['en', 'ja', 'zh'] as const) {
  test(`a narrow ${lang} panel can compare every set and return to a custom starting point`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 650 });
    await page.addInitScript(() => {
      if (window !== window.top) return;
      localStorage.setItem('appearance', 'blueprint');
      localStorage.setItem(
        'appearance-reading',
        JSON.stringify({ scaleVersion: 2, fontSize: 121, chapter: 'press', transparency: 'solid', motion: 'reduced' }),
      );
    });
    await page.goto(lang === 'zh' ? '/' : `/${lang}/`);
    const panel = await collapse(page, 4);
    const start = await settings(page);
    const buttons = panel.locator('.compact-arrows button');
    const restore = panel.locator('.compact-restore');
    await expect(restore).toBeDisabled();
    await buttons.first().click();
    await expect(panel.locator('output.sr-only')).toContainText(APPEARANCE_SETS[APPEARANCE_SETS.length - 1][lang]);
    for (const { set, ...names } of APPEARANCE_SETS) {
      await buttons.last().click();
      await expect(panel.locator('.appearance-heading strong')).toHaveText(names[lang]);
      await expect(page.locator('html')).toHaveAttribute('data-appearance', set.palette);
      await expect(panel.locator('.compact-art svg')).toBeVisible();
      expect(await panel.locator('header').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThan(2);
      await expect(panel.locator('.appearance-icon')).toBeInViewport({ ratio: 1 });
    }
    await expect(restore).toBeEnabled();
    await restore.press('Space');
    await expect(restore).toBeDisabled();
    await expect(restore).toBeFocused();
    expect(await settings(page)).toEqual(start);
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-appearance-toggle]')).toBeFocused();
  });
}

test('folded color navigation wraps, reveals the selected swatch and respects panel movement', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 704 });
  await page.goto('/en/');
  const panel = await collapse(page);
  const heading = panel.locator('.appearance-heading');
  const root = page.locator('html');
  const restore = panel.getByRole('button', { name: 'Restore starting settings' });
  await heading.press('ArrowLeft');
  await expect(root).toHaveAttribute('data-appearance', 'moonlight');
  await expect(restore).toBeEnabled();
  await heading.press('ArrowRight');
  await expect(root).toHaveAttribute('data-appearance', 'original');
  await expect(restore).toBeDisabled();
  await panel.getByRole('button', { name: 'Previous preset' }).click();
  await heading.press('Alt+ArrowRight');
  await expect(root).toHaveAttribute('data-appearance', 'moonlight');
  await heading.press('Space');
  await expect(heading).toBeFocused();
  await expect(panel.locator('[data-palette-id="moonlight"]')).toBeInViewport({ ratio: 0.95 });
  await panel.locator('.appearance-undo').click();
  await expect(root).toHaveAttribute('data-appearance', 'original');
  for (const tab of [2, 3]) {
    await panel.locator('.appearance-tabs button').nth(tab).click();
    await heading.click();
    await expect(panel.locator('.compact-presets')).toHaveCount(0);
    await heading.click();
  }
});

test('the small switcher keeps the reading line free of floating tools and restores keyboard access', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/post/astro-koharu-guide');
  const chapter = page.locator('article.prose > .custom-content > h2').nth(7);
  await expect(page.locator('.code-block-wrapper button').first()).toBeAttached();
  await chapter.evaluate(async (el) => {
    await document.fonts.ready;
    window.scrollBy({ top: el.getBoundingClientRect().top - 120, behavior: 'instant' });
  });
  const panel = await collapse(page, 1);
  const toggle = page.locator('[data-appearance-toggle]');
  await expect(toggle).toHaveCSS('opacity', '0');
  await expect(page.locator('[data-floating-group]')).toHaveCSS('pointer-events', 'none');
  for (const size of ['106', '102', '96', '120']) {
    await panel.getByRole('button', { name: '下一个预设' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-reading-font-size', size);
    expect(Math.abs((await chapter.evaluate((el) => el.getBoundingClientRect().top)) - 120)).toBeLessThan(4);
  }
  await panel.getByRole('button', { name: '回到试换前' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-reading-font-size', '100');
  await page.keyboard.press('Tab');
  await toggle.focus();
  await expect(toggle).toHaveCSS('opacity', '1');
  await expect(toggle).toBeInViewport({ ratio: 1 });
  await toggle.press('Space');
  await expect(panel).toHaveCount(0);
});

test('a newer palette in a second tab supersedes the comparison baseline', async ({ page, context }) => {
  await page.goto('/en/');
  const panel = await collapse(page);
  const next = panel.getByRole('button', { name: 'Next preset' });
  const restore = panel.locator('.compact-restore');
  await next.click();
  await next.click();
  await expect(restore).toBeEnabled();
  const other = await context.newPage();
  try {
    await other.goto('/en/');
    await other.evaluate(() => localStorage.setItem('appearance', 'harbor'));
    await expect(panel.locator('.appearance-heading strong')).toHaveText('Harbor dusk');
    await expect(restore).toBeDisabled();
    await next.click();
    await next.click();
    await restore.click();
    await expect(page.locator('html')).toHaveAttribute('data-appearance', 'harbor');
  } finally {
    await other.close();
  }
});
