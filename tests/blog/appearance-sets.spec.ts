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

async function openSets(page: Page) {
  await page.locator('[data-appearance-toggle]').click();
  const panel = page.locator('.appearance-panel');
  await panel.locator('.appearance-tabs button').last().click();
  await expect(panel.locator('[data-appearance-set]')).toHaveCount(APPEARANCE_SETS.length);
  return panel;
}

for (const [lang, width, height] of [
  ['en', 320, 665],
  ['ja', 390, 844],
  ['zh', 844, 390],
] as const) {
  test(`set covers are legible and match live settings in ${lang} at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: lang === 'ja' ? 'light' : 'dark' });
    await page.goto(lang === 'zh' ? '/' : `/${lang}/`);
    const panel = await openSets(page);
    const root = page.locator('html');
    for (const { set, ...name } of APPEARANCE_SETS) {
      const { palette, reading } = set;
      const button = panel.locator(`[data-appearance-set="${palette}"]`);
      await expect(button).toContainText(name[lang]);
      await expect(button).toContainText(`${reading.fontSize}%`);
      await expect(button.locator('svg.palette-print')).toBeVisible();
      await button.click();
      await expect(button).toHaveAttribute('aria-pressed', 'true');
      await expect(panel.locator('[data-appearance-set][aria-pressed="true"]')).toHaveCount(1);
      await expect(root).toHaveAttribute('data-appearance', palette);
      const applied = await root.evaluate((node) =>
        Object.fromEntries(
          Object.entries(node.dataset)
            .filter(([key]) => key.startsWith('reading'))
            .map(([key, value]) => [key[7].toLowerCase() + key.slice(8), value]),
        ),
      );
      expect(applied).toMatchObject(Object.fromEntries(Object.entries(reading).map(([key, value]) => [key, String(value)])));
      expect(
        await panel.evaluate((el) =>
          [...el.querySelectorAll('.appearance-tabs button,.set-choice,.set-caption,.appearance-scroll')]
            .filter((node) => node.scrollWidth > node.clientWidth + 1)
            .map((node) => node.textContent),
        ),
      ).toEqual([]);
      await expect(panel.locator('.appearance-footer button')).toBeInViewport({ ratio: 0.98 });
    }
    await page.reload();
    await openSets(page);
    await expect(panel.locator('[data-appearance-set="orbit"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(panel.locator('.appearance-undo')).toBeDisabled();
  });
}

test('undo restores a custom palette and layout without touching independent or later preferences', async ({ page }) => {
  await page.goto('/robots.txt');
  await page.evaluate(() => {
    localStorage.setItem('appearance', 'sage');
    localStorage.setItem(
      'appearance-reading',
      JSON.stringify({
        scaleVersion: 2,
        font: 'mono',
        fontSize: 117,
        measure: 'book',
        texture: 'dots',
        cards: 'theme',
        corners: 'square',
        density: 'spacious',
        transparency: 'solid',
        motion: 'reduced',
      }),
    );
    localStorage.setItem('appearance-scenery', JSON.stringify({ ambientLight: 'off', effect: 'none', contrast: 119 }));
  });
  await page.goto('/post/getting-started');
  const snapshot = () =>
    page.evaluate(() => {
      const root = document.documentElement;
      return Object.fromEntries(
        Object.entries(root.dataset).filter(([key]) => key === 'appearance' || key.startsWith('reading')),
      );
    });
  const original = await snapshot();
  const scenery = () => page.evaluate(() => localStorage.getItem('appearance-scenery'));
  const before = await scenery();
  const panel = await openSets(page);
  const undo = panel.locator('.appearance-undo');
  const choose = panel.locator('[data-appearance-set="camellia"]');
  await choose.click();
  await choose.click();
  await expect(undo).toBeEnabled();
  expect(await snapshot()).toMatchObject({
    appearance: 'camellia',
    readingFont: 'serif',
    readingCards: 'album',
    readingMotion: 'reduced',
    readingTransparency: 'solid',
  });
  await panel.getByRole('button', { name: '阅读与界面', exact: true }).click();
  await panel.getByRole('combobox', { name: '悬浮工具栏', exact: true }).selectOption('mobile');
  await panel.getByRole('button', { name: '搭配', exact: true }).click();
  await expect(choose).toHaveAttribute('aria-pressed', 'true');
  await undo.press('Space');
  expect(await snapshot()).toEqual({ ...original, readingToolbar: 'mobile' });
  expect(await scenery()).toBe(before);
  await expect(undo).toBeDisabled();
  await expect(undo).toBeFocused();
});

test('a changed layout, a cross-tab write or a reset retires a stale set undo', async ({ page, context }) => {
  await page.goto('/en/');
  const panel = await openSets(page);
  const apply = panel.locator('[data-appearance-set="grove"]');
  const undo = panel.locator('.appearance-undo');
  await apply.click();
  await panel.getByRole('button', { name: 'Reading & layout' }).click();
  await expect(undo).toBeDisabled();
  await panel.locator('[data-card-layout="album"]').click();
  await panel.getByRole('button', { name: 'Sets', exact: true }).click();
  await expect(apply).toHaveAttribute('aria-pressed', 'false');
  await expect(undo).toBeDisabled();
  await apply.click();
  await expect(undo).toBeEnabled();
  const other = await context.newPage();
  try {
    await other.goto('/robots.txt');
    await other.evaluate(() => localStorage.setItem('appearance', 'amber'));
    await expect(page.locator('html')).toHaveAttribute('data-appearance', 'amber');
    await expect(undo).toBeDisabled();
  } finally {
    await other.close();
  }
  await apply.click();
  await panel.locator('.appearance-footer button').click();
  await expect(undo).toBeDisabled();
  await expect(page.locator('html')).toHaveAttribute('data-appearance', 'original');
  await expect(page.locator('html')).toHaveAttribute('data-reading-cards', 'theme');
});

test('a late palette snapshot cannot replace a set applied by keyboard', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await page.locator('[data-appearance-toggle]').click();
  await page.evaluate(() => {
    Object.defineProperty(document, 'startViewTransition', {
      value: (apply: () => void) => {
        window.addEventListener('finish-palette', apply, { once: true });
        return { finished: new Promise(() => {}), skipTransition() {} };
      },
    });
  });
  const panel = page.locator('.appearance-panel');
  const root = page.locator('html');
  await panel.locator('[data-palette-id="lavender"]').press('Space');
  await expect(root).toHaveClass(/appearance-transition/);
  await panel.getByRole('button', { name: '搭配', exact: true }).press('Space');
  await panel.locator('[data-appearance-set="harbor"]').press('Space');
  await page.evaluate(() => window.dispatchEvent(new Event('finish-palette')));
  await expect(root).toHaveAttribute('data-appearance', 'harbor');
  await expect(root).not.toHaveClass(/appearance-transition/);
  await expect(root).toHaveAttribute('data-reading-cards', 'compact');
  await panel.locator('.appearance-undo').press('Space');
  await expect(root).toHaveAttribute('data-appearance', 'lavender');
  await expect(root).toHaveAttribute('data-reading-cards', 'theme');
});
