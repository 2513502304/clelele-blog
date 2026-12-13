import { expect, type Page, test } from '@playwright/test';
import { APPEARANCE_SETS } from '../../src/components/theme/appearance-sets';
import { MAX_SAVED_SETS } from '../../src/components/theme/saved-sets';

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
    const save = { zh: '保存当前搭配', en: 'Save current set', ja: '現在のセットを保存' };
    await expect(panel.locator('[data-save-set]')).toHaveAccessibleName(save[lang]);
    for (const { set, ...name } of APPEARANCE_SETS) {
      const { palette, reading } = set;
      const button = panel.locator(`[data-appearance-set="${palette}"]`);
      await expect(button).toContainText(name[lang]);
      await expect(button).toContainText(`${reading.fontSize}%`);
      const art = button.locator('svg.palette-print, svg.palette-mark');
      await expect(art).toBeVisible();
      await expect(button.locator('strong small')).toHaveCount(reading.chapter === 'theme' ? 0 : 1);
      if (await art.evaluate((node) => node.classList.contains('palette-mark'))) {
        const specimen = button.locator('.reading-sample + svg');
        const right = await specimen.evaluate((node) => node.getBoundingClientRect().right);
        expect(await art.evaluate((node) => node.getBoundingClientRect().left)).toBeGreaterThan(right);
      }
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
    const last = APPEARANCE_SETS[APPEARANCE_SETS.length - 1].set;
    await expect(panel.locator(`[data-appearance-set="${last.palette}"]`)).toHaveAttribute('aria-pressed', 'true');
    await expect(root).toHaveAttribute('data-reading-chapter', last.reading.chapter);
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
        chapter: 'press',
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
    readingChapter: 'theme',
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

test('a personal set survives reset and restores only the saved page choices', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/robots.txt');
  await page.evaluate(() => {
    localStorage.setItem('appearance', 'ocean');
    localStorage.setItem(
      'appearance-reading',
      JSON.stringify({
        scaleVersion: 2,
        fontSize: 123,
        chapter: 'bookmark',
        cards: 'text',
        corners: 'soft',
        lineHeight: 2.1,
        motion: 'reduced',
        transparency: 'solid',
        texture: 'dots',
      }),
    );
  });
  await page.goto('/');
  const panel = await openSets(page);
  const add = panel.locator('[data-save-set]');
  const name = panel.getByRole('textbox', { name: '搭配名称' });
  const item = panel.locator('[data-saved-set]');
  await add.click();
  await expect(name).toBeFocused();
  await name.fill('小夜曲');
  await name.press('Escape');
  await expect(name).toHaveCount(0);
  await expect(add).toBeFocused();
  await expect(item).toHaveCount(0);
  await add.click();
  await name.fill('  读完这一章  ');
  await name.press('Enter');
  await expect(item).toHaveAttribute('data-saved-set', '读完这一章');
  await expect(item).toHaveAttribute('aria-pressed', 'true');
  await expect(add).toBeDisabled();
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('appearance-saved-sets') ?? '{}'));
  expect(stored.version).toBe(2);
  expect(stored.items[0].set.reading.chapter).toBe('bookmark');
  expect(stored.items).toHaveLength(1);
  expect(stored.items[0].set.reading).not.toHaveProperty('motion');
  expect(stored.items[0].set.reading).not.toHaveProperty('transparency');
  expect(stored.items[0].set.reading).not.toHaveProperty('toolbar');
  await panel.locator('.appearance-footer button').click();
  await expect(item).toHaveAttribute('aria-pressed', 'false');
  await page.reload();
  await openSets(page);
  await item.click();
  const root = page.locator('html');
  await expect(root).toHaveAttribute('data-appearance', 'ocean');
  await expect(root).toHaveAttribute('data-reading-font-size', '123');
  await expect(root).toHaveAttribute('data-reading-chapter', 'bookmark');
  await expect(root).toHaveAttribute('data-reading-cards', 'text');
  await expect(root).toHaveAttribute('data-reading-line-height', '2.1');
  await expect(root).toHaveAttribute('data-reading-texture', 'dots');
  await expect(root).toHaveAttribute('data-reading-corners', 'soft');
  await expect(root).toHaveAttribute('data-reading-motion', 'full');
  await expect(root).toHaveAttribute('data-reading-transparency', 'glass');
  await panel.locator('.appearance-undo').click();
  await expect(root).toHaveAttribute('data-appearance', 'original');
  await item.click();
  const remove = panel.getByRole('button', { name: '移除 · 读完这一章' });
  await remove.click();
  await expect(panel.getByRole('button', { name: '取消' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(remove).toBeFocused();
  await expect(item).toBeVisible();
  await remove.click();
  await panel.locator('.set-confirm [type=submit]').click();
  await expect(item).toHaveCount(0);
  await expect(root).toHaveAttribute('data-appearance', 'ocean');
  await expect(add).toBeFocused();
  await page.reload();
  await openSets(page);
  await expect(item).toHaveCount(0);
});

test('a full shelf and a concurrent removal keep other saved sets intact', async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/robots.txt');
  const shelf = {
    version: 2,
    items: APPEARANCE_SETS.slice(0, MAX_SAVED_SETS).map(({ set }, i) => ({ name: `PersonalSet${i}LongCaption`, set })),
  };
  await page.evaluate((data) => localStorage.setItem('appearance-saved-sets', JSON.stringify(data)), shelf);
  await page.goto('/en/');
  const panel = await openSets(page);
  const buttons = panel.locator('[data-saved-set]');
  await expect(buttons).toHaveCount(6);
  await expect(panel.locator('[data-save-set]')).toBeDisabled();
  await expect(panel.locator('.saved-message')).toContainText('Remove a set');
  expect(await panel.locator('.appearance-scroll').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await panel.getByRole('button', { name: 'Remove · PersonalSet5LongCaption' }).click();
  const other = await context.newPage();
  try {
    await other.goto('/robots.txt');
    await other.evaluate((data) => localStorage.setItem('appearance-saved-sets', JSON.stringify(data)), {
      version: shelf.version,
      items: shelf.items.slice(1),
    });
    await expect(buttons).toHaveCount(5);
    await expect(panel.locator('.set-confirm')).toHaveCount(0);
    await expect(panel.locator('.saved-message')).toContainText('list changed');
    await expect(buttons.last()).toHaveAttribute('data-saved-set', 'PersonalSet5LongCaption');
    await expect(panel.locator('[data-save-set]')).toBeEnabled();
    await other.evaluate(() => localStorage.removeItem('appearance-saved-sets'));
    await expect(buttons).toHaveCount(0);
  } finally {
    await other.close();
  }
});

for (const failure of ['quota', 'unknown'] as const) {
  test(`personal sets keep existing data and stay honest about ${failure} storage`, async ({ page }) => {
    await page.addInitScript((mode) => {
      if (mode === 'unknown') {
        localStorage.setItem('appearance-saved-sets', '{"version":3,"items":[]}');
        return;
      }
      const put = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === 'appearance-saved-sets') throw new DOMException('Storage full', 'QuotaExceededError');
        return put.call(this, key, value);
      };
    }, failure);
    await page.goto('/ja/');
    const panel = await openSets(page);
    const add = panel.locator('[data-save-set]');
    if (failure === 'quota') {
      await add.click();
      await panel.getByRole('button', { name: '保存', exact: true }).click();
      await expect(panel.locator('.saved-message')).toContainText('保存できません');
      await panel.getByRole('button', { name: 'キャンセル' }).click();
    } else {
      await expect(add).toBeDisabled();
      await expect(panel.locator('.saved-message')).toContainText('データは保持');
    }
    await panel.locator('[data-appearance-set="harbor"]').click();
    await expect(page.locator('html')).toHaveAttribute('data-appearance', 'harbor');
    await expect(panel.locator('[data-saved-set]')).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('appearance-saved-sets'))).toBe(
      failure === 'quota' ? null : '{"version":3,"items":[]}',
    );
  });
}

test('an old shelf is usable without writing a migration until the reader saves a different chapter style', async ({
  page,
}) => {
  const { palette, reading } = APPEARANCE_SETS[0].set;
  const legacy = { palette, reading: { ...reading, chapter: undefined } };
  const raw = JSON.stringify({ version: 1, items: [{ name: 'Library', set: legacy }] });
  await page.goto('/robots.txt');
  await page.evaluate((data) => localStorage.setItem('appearance-saved-sets', data), raw);
  await page.goto('/en/');
  const panel = await openSets(page);
  const current = panel.locator('[data-saved-set="Library"]');
  const save = panel.locator('[data-save-set]');
  await current.click();
  await expect(save).toBeDisabled();
  await expect(page.locator('html')).toHaveAttribute('data-reading-chapter', 'theme');
  await panel.locator('.appearance-tabs button').nth(1).click();
  await panel.locator('[data-chapter-style="folio"]').click();
  await panel.locator('.appearance-tabs button').last().click();
  await expect(current).toHaveAttribute('aria-pressed', 'false');
  await expect(panel.locator('.appearance-undo')).toBeDisabled();
  await save.click();
  const shelf = () => page.evaluate(() => localStorage.getItem('appearance-saved-sets'));
  expect(await shelf()).toBe(raw);
  const input = panel.locator('.set-confirm input');
  await input.fill('Folio');
  await input.press('Enter');
  await expect(panel.locator('[data-saved-set="Folio"]')).toHaveAttribute('aria-pressed', 'true');
  expect(JSON.parse((await shelf()) ?? 'null')).toEqual({
    version: 2,
    items: [
      { name: 'Library', set: { palette, reading } },
      { name: 'Folio', set: { palette, reading: { ...reading, chapter: 'folio' } } },
    ],
  });
});
