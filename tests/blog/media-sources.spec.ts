import { expect, test } from '@playwright/test';

const article = '/post/note/shoka-features';
const playlist = /[?&]server=\w+&type=\w+&id=/;

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    return url.hostname === '127.0.0.1' && !url.pathname.startsWith('/api/') ? route.continue() : route.abort();
  });
});

test.describe('without a JavaScript runtime', () => {
  test.use({ javaScriptEnabled: false });

  test('audio and video sources remain ordinary links on a small screen', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 650 });
    await page.goto(article);
    const links = page.locator('article .media-sources a');
    await expect(links).toHaveCount(5);
    await expect(links.first()).toHaveText('示例音频');
    await expect(links.first()).toHaveAttribute('href', /^https:\/\/music\.163\.com\//);
    await expect(links.last()).toHaveText('测试 2');
    for (const link of await links.all()) {
      await expect(link).toBeVisible();
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
      const box = await link.boundingBox();
      expect(box && box.x + box.width).toBeLessThanOrEqual(321);
    }
  });
});

test('links remain usable until the player is ready and print even before a player loads', async ({ page }) => {
  let fail = true;
  let release = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(playlist, async (route) => {
    await pending;
    return fail
      ? route.fulfill({ status: 403 })
      : route.fulfill({ json: [{ name: 'Test', artist: 'Test', url: '/noop.wav' }] });
  });
  await page.goto(article);
  const first = page.locator('article [data-audio-player]').first();
  const source = first.locator('.media-sources a');
  await expect(first.locator('[data-media-pending]')).toBeAttached();
  await expect(source).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(source).toBeVisible();
  await expect(page.locator('[data-video-player] .media-sources a').last()).toBeVisible();
  await page.emulateMedia({ media: 'screen' });
  try {
    await first.scrollIntoViewIfNeeded();
    await expect(first.locator('.audio-player-loading')).toContainText('加载播放列表');
    await expect(source).toBeVisible();
  } finally {
    release();
  }
  await expect(first.getByRole('alert')).toBeVisible();
  await expect(source).toBeVisible();
  fail = false;
  await first.getByRole('button', { name: '重试' }).click();
  await expect(first.locator('.audio-player-song-item')).toBeVisible();
  await expect(source).toHaveCount(1);
  await expect(source).toBeHidden();
  await page.emulateMedia({ media: 'print' });
  await expect(source).toBeVisible();
  await expect(first.locator('.audio-player-controls')).toBeHidden();
  await page.emulateMedia({ media: 'screen' });
  await expect(source).toBeHidden();
});

test('a rendering failure stays local to one player and keeps its original links and retry action', async ({ page }) => {
  await page.route(playlist, (route) => route.fulfill({ json: [] }));
  await page.goto(article);
  const video = page.locator('[data-video-player]').last();
  await expect(video.locator('[data-media-pending]')).toBeAttached();
  // Simulate a malformed author from an older post. The primary source and
  // other portals must survive even if React rejects the player subtree.
  const original = await video.getAttribute('data-src');
  if (!original) throw new Error('Missing sample video');
  await video.evaluate((el) => {
    el.dataset.src = JSON.stringify([{ url: '/fixture.mp4', author: { invalid: true } }]);
  });
  await video.scrollIntoViewIfNeeded();
  await expect(video.getByRole('alert')).toBeVisible();
  await expect(video.locator('.media-sources a').last()).toBeVisible();
  await expect(page.locator('.code-block-wrapper button').first()).toBeAttached();
  await video.evaluate((el, value) => el.setAttribute('data-src', value), original);
  await video.getByRole('button', { name: '重试' }).click();
  await expect(video.locator('.audio-player-controls')).toBeVisible();
  await expect(video.locator('.media-sources a').last()).toBeHidden();
  await expect(page.locator('.code-block-wrapper button').first()).toBeAttached();
});
