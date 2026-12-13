import { expect, type Page, test } from '@playwright/test';

const audioChunk = /\/AudioPlayer(?:\.[\w-]+\.js|\.tsx)(?:\?|$)/;
const videoChunk = /\/VideoPlayer(?:\.[\w-]+\.js|\.tsx)(?:\?|$)/;
const playlist = /[?&]server=\w+&type=\w+&id=/;

function tracks(url = '/silence.wav') {
  return Array.from({ length: 8 }, (_, index) => ({
    url,
    artist: 'Test ensemble',
    name: index ? `Evening ${index + 1}` : '海边的最后一列火车 · The last train to the coast',
    lrc: '[00:00.00]Blue\n[00:01.80]A long day\n[00:05.00]Home',
  }));
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    return url.hostname === '127.0.0.1' && !url.pathname.startsWith('/api/') ? route.continue() : route.abort();
  });
});

test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map((error) => error.message)).toEqual([]);
});

async function toggle(page: Page) {
  const toolbar = page.locator('[data-toolbar-toggle]');
  if ((await toolbar.getAttribute('aria-expanded')) === 'false') await toolbar.click();
  await page.locator('[data-bgm-toggle]').click();
}

test('closing during playlist resolution and reopening shares one request and one audio element', async ({ page }) => {
  let count = 0;
  let release = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  const players: string[] = [];
  page.on('request', (request) => {
    if (audioChunk.test(request.url()) || videoChunk.test(request.url())) players.push(request.url());
  });
  await page.addInitScript(() => {
    const NativeAudio = window.Audio;
    window.Audio = class extends NativeAudio {
      constructor(...args: ConstructorParameters<typeof NativeAudio>) {
        super(...args);
        const root = document.documentElement;
        root.dataset.audioCount = String(Number(root.dataset.audioCount || 0) + 1);
      }
    };
  });
  await page.route(playlist, async (route) => {
    count++;
    await pending;
    return route.fulfill({ json: tracks() });
  });
  await page.goto('/en/post/getting-started');
  const trigger = page.locator('[data-bgm-toggle]');
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  expect(players).toEqual([]);
  const root = page.locator('html');
  await expect(root).not.toHaveAttribute('data-audio-count');
  const panel = page.locator('.bgm-panel');
  try {
    await toggle(page);
    await expect.poll(() => count).toBe(1);
    await expect(panel).toContainText('Loading playlist');
    await expect(root).toHaveAttribute('data-audio-count', '1');
    await toggle(page);
    await expect(panel).toHaveCount(0);
  } finally {
    release();
  }
  await toggle(page);
  await expect(panel.locator('.audio-player-song-item')).toHaveCount(8);
  await expect(root).toHaveAttribute('data-audio-count', '1');
  expect(count).toBe(1);
  expect(players.some((url) => videoChunk.test(url))).toBe(false);
  await trigger.press('Escape');
  await expect(panel).toHaveCount(0);
});

test('opening music from the keyboard places focus immediately and Escape returns to the trigger', async ({
  page,
  browserName,
}) => {
  await page.route(playlist, (route) => route.fulfill({ json: tracks() }));
  await page.goto('/en/');
  const trigger = page.locator('[data-bgm-toggle]');
  await trigger.press('Enter');
  const close = page.getByRole('button', { name: 'Close panel' });
  await expect(close).toBeFocused();
  await expect(page.locator('.bgm-panel .audio-player-btn-play')).toBeVisible();
  // Option+Tab includes buttons in macOS WebKit's default keyboard mode.
  await page.keyboard.press(browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab');
  await expect(page.locator('.bgm-panel .audio-player-disc-button')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(close).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test('an unavailable source is retryable, and a successful empty playlist stays distinct', async ({ page }) => {
  let count = 0;
  await page.route(playlist, (route) => {
    count++;
    return count === 1 ? route.fulfill({ status: 403 }) : route.fulfill({ json: [] });
  });
  await page.goto('/ja/');
  await toggle(page);
  const panel = page.locator('.bgm-panel');
  await expect(panel.getByRole('alert')).toContainText('プレイリストを読み込めませんでした');
  await panel.getByRole('button', { name: '再試行' }).click();
  await expect(panel).toContainText('トラックが見つかりません');
  await expect(panel.getByRole('alert')).toHaveCount(0);
  expect(count).toBe(2);
});

test('a failed player chunk can be retried even when the browser caches the rejection', async ({ page }) => {
  let failed = false;
  await page.route(audioChunk, (route) => {
    if (failed) return route.continue();
    failed = true;
    return route.abort();
  });
  await page.route(playlist, (route) => route.fulfill({ json: tracks() }));
  await page.goto('/en/');
  await toggle(page);
  const panel = page.locator('.bgm-panel');
  await expect(panel.getByRole('alert')).toContainText('Could not open the player.');
  await panel.getByRole('button', { name: 'Retry' }).click();
  await expect(panel.locator('.audio-player-song-item')).toHaveCount(8);
});

for (const [width, height] of [
  [320, 560],
  [390, 844],
  [844, 390],
]) {
  test(`music controls and the final track stay reachable at ${width}×${height} with external icons blocked`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.route(playlist, (route) => route.fulfill({ json: tracks() }));
    await page.goto('/en/');
    await toggle(page);
    const panel = page.locator('.bgm-panel');
    const controls = panel.locator('.audio-player-buttons');
    await expect(controls.locator('button svg')).toHaveCount(5);
    const sizes = await controls.locator('button').evaluateAll((els) => els.map((button) => button.clientWidth));
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(28);
    expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThan(2);
    await controls.getByRole('button', { name: 'Mute', exact: true }).click();
    await expect(controls.getByRole('button', { name: 'Unmute', exact: true })).toBeVisible();
    const last = panel.locator('.audio-player-song-item').last();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport({ ratio: 0.95 });
    await expect(page.getByRole('button', { name: 'Close panel' })).toBeInViewport({ ratio: 1 });
    await page.getByRole('button', { name: 'Close panel' }).click();
    await expect(panel).toHaveCount(0);
  });
}

async function simulateAudio(page: Page, withDenials = false) {
  // Headless engines can dispatch playing without advancing their clock.
  // Drive just the audio events. The queue, controls and navigation stay real.
  await page.addInitScript((deny) => {
    class TestAudio extends EventTarget {
      src = '';
      currentTime = 0;
      duration = 30;
      attempts = 0;
      rejectLast?: (reason: unknown) => void;
      play() {
        this.attempts++;
        if (deny && this.attempts === 1) return Promise.reject(new DOMException('Blocked', 'NotAllowedError'));
        if (deny && this.attempts === 2) {
          return new Promise<void>((_, reject) => {
            this.rejectLast = reject;
          });
        }
        queueMicrotask(() => {
          this.currentTime = 6;
          for (const type of ['durationchange', 'playing', 'timeupdate']) this.dispatchEvent(new Event(type));
          this.rejectLast?.(new DOMException('Previous song rejected', 'NotAllowedError'));
        });
        return Promise.resolve();
      }
      pause() {
        this.dispatchEvent(new Event('pause'));
      }
    }
    Object.defineProperty(window, 'Audio', { value: TestAudio });
  }, withDenials);
}

test('a denied play offers a retry and a late failure cannot interrupt the next song', async ({ page }) => {
  await simulateAudio(page, true);
  await page.route(playlist, (route) => route.fulfill({ json: tracks() }));
  await page.goto('/en/post/note/shoka-features');
  const first = page.locator('article [data-audio-player]').first();
  await first.scrollIntoViewIfNeeded();
  const play = first.locator('.audio-player-btn-play');
  const source = first.locator('.media-sources a');
  await play.click();
  await expect(play).toHaveAccessibleName('Retry playback');
  await expect(play).toHaveAttribute('aria-busy', 'false');
  await expect(source).toBeVisible();
  await play.click();
  await expect(play).toHaveAttribute('aria-busy', 'true');
  await first.locator('.audio-player-song-item').nth(1).click();
  await expect(first.locator('.audio-player-song-name')).toHaveText('Evening 2');
  await expect(play).toHaveAccessibleName('Pause');
  await expect(play).toHaveAttribute('aria-busy', 'false');
  await expect(source).toBeHidden();
});

test('a failed playlist click leaves background music playing until a keyboard retry succeeds', async ({ page }) => {
  await simulateAudio(page);
  await page.route(playlist, (route) => route.fulfill({ json: tracks() }));
  await page.goto('/en/post/note/shoka-features');
  await toggle(page);
  const background = page.locator('.bgm-panel .audio-player-btn-play');
  await background.click();
  await expect(background).toHaveAccessibleName('Pause');
  await page.getByRole('button', { name: 'Close panel' }).click();

  const inline = page.locator('article [data-audio-player]').first();
  await inline.scrollIntoViewIfNeeded();
  await page.evaluate(() => {
    const play = window.Audio.prototype.play;
    window.Audio.prototype.play = () => {
      window.Audio.prototype.play = play;
      return Promise.reject(new DOMException('Blocked', 'NotAllowedError'));
    };
  });
  const row = inline.locator('.audio-player-song-item').first();
  const control = inline.locator('.audio-player-btn-play');
  await row.click();
  await expect(control).toHaveAccessibleName('Retry playback');
  await toggle(page);
  await expect(background).toHaveAccessibleName('Pause');
  await page.getByRole('button', { name: 'Close panel' }).click();
  await row.press('Enter');
  await expect(control).toHaveAccessibleName('Pause');
  await toggle(page);
  await expect(background).toHaveAccessibleName('Play');
});

test('an older buffering video cannot take the audio back from a later selection', async ({ page }) => {
  await simulateAudio(page);
  await page.route(playlist, (route) => route.fulfill({ json: tracks() }));
  await page.goto('/en/post/note/shoka-features');
  const inline = page.locator('article [data-video-player]').last();
  await inline.scrollIntoViewIfNeeded();
  const video = inline.locator('video');
  await video.evaluate((el) => {
    // Keep the first play pending until a different player has actually started.
    Object.defineProperties(el, {
      src: { writable: true, value: '' },
      paused: { value: false },
      play: {
        value: () =>
          new Promise<void>((resolve) => {
            el.addEventListener('playing', () => resolve(), { once: true });
          }),
      },
      pause: {
        value: () => {
          el.dataset.paused = 'true';
          el.dispatchEvent(new Event('pause'));
        },
      },
    });
  });
  await inline.locator('.audio-player-song-item').first().click();
  const control = inline.locator('.audio-player-btn-play');
  await expect(control).toHaveAttribute('aria-busy', 'true');
  await toggle(page);
  const background = page.locator('.bgm-panel .audio-player-btn-play');
  await background.click();
  await expect(background).toHaveAccessibleName('Pause');
  await video.dispatchEvent('playing');
  await expect(video).toHaveAttribute('data-paused', 'true');
  await expect(control).toHaveAttribute('aria-busy', 'false');
  await expect(background).toHaveAccessibleName('Pause');
});

test('the active song starts from the list, keeps playing across navigation and pauses without seeking', async ({ page }) => {
  await simulateAudio(page);
  let requests = 0;
  await page.route(playlist, (route) => {
    requests++;
    return route.fulfill({ json: tracks().slice(0, 1) });
  });
  await page.goto('/en/post/getting-started');
  await toggle(page);
  const panel = page.locator('.bgm-panel');
  const song = panel.locator('.audio-player-song-item[aria-current="true"]');
  const play = panel.locator('.audio-player-btn-play');
  const time = panel.locator('.audio-player-time-value');
  await song.click();
  await expect(play).toHaveAccessibleName('Pause');
  await expect(time).toContainText(/00:0[1-9] \/ 00:30/);
  await page.getByRole('button', { name: 'Close panel' }).click();
  await expect(panel).toHaveCount(0);
  await page
    .locator('#site-header a:visible')
    .filter({ has: page.locator('img') })
    .click();
  await expect(page).toHaveURL(/\/en\/?$/);
  await toggle(page);
  await expect(play).toHaveAccessibleName('Pause');
  await song.press('Space');
  await expect(play).toHaveAccessibleName('Play');
  await expect(time).toHaveText('00:06 / 00:30');
  expect(requests).toBe(1);
});

test('changing songs clears the previous lyrics and ignores failed responses', async ({ page }) => {
  await simulateAudio(page);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const songs = tracks();
  songs[1].lrc = 'https://test.invalid/lyrics';
  let finish = () => {};
  const gate = new Promise<void>((resolve) => {
    finish = resolve;
  });
  await page.route(playlist, (route) => route.fulfill({ json: songs }));
  await page.route(songs[1].lrc, async (route) => {
    await gate;
    return route.fulfill({ status: 403, body: '[00:00.00]Not lyrics' });
  });
  await page.goto('/en/post/getting-started');
  await toggle(page);
  await page.evaluate(() => {
    document.documentElement.dataset.readingMotion = 'reduced';
  });
  const panel = page.locator('.bgm-panel');
  const lyrics = panel.locator('.audio-player-lrc');
  await expect(lyrics).toContainText('Blue');
  const height = await lyrics.evaluate((el) => el.clientHeight);
  await expect(lyrics.locator('.audio-player-lrc-inner')).toHaveCSS('transition-duration', '0s');
  try {
    await panel.locator('.audio-player-song-item').nth(1).click();
    await expect(lyrics).toHaveAttribute('aria-busy', 'true');
    await expect(lyrics).not.toContainText('Blue');
    expect(await lyrics.evaluate((el) => el.clientHeight)).toBe(height);
    await expect(panel.locator('.audio-player-disc.spinning')).toHaveCSS('animation-name', 'none');
  } finally {
    finish();
  }
  await expect(lyrics).toHaveCount(0);
  await panel.locator('.audio-player-song-item').nth(2).click();
  await expect(lyrics.locator('.current')).toHaveText('Home');
});

test('inline audio and video start near the reader and retain the paragraph below a delayed playlist', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const chunks: string[] = [];
  page.on('request', (request) => {
    if (audioChunk.test(request.url()) || videoChunk.test(request.url())) chunks.push(request.url());
  });
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(playlist, async (route) => {
    await gate;
    return route.fulfill({ json: tracks() });
  });
  await page.goto('/en/post/getting-started');
  await expect(page.locator('article .custom-content')).toBeVisible();
  await page.evaluate(() => {
    const content = document.querySelector('article .custom-content');
    if (!content) throw Error('Missing article');
    const audio = document.createElement('div');
    audio.dataset.audioPlayer = '';
    audio.dataset.src = JSON.stringify([{ list: ['https://music.163.com/song?id=42'] }]);
    audio.style.marginTop = '3600px';
    const paragraph = document.createElement('p');
    paragraph.id = 'listener';
    paragraph.textContent = 'Read on';
    const video = document.createElement('div');
    video.dataset.videoPlayer = '';
    video.dataset.src = JSON.stringify([{ name: 'Fixture', url: '/test-video.mp4' }]);
    video.style.marginBlock = '3600px';
    content.append(audio, paragraph, video);
    document.dispatchEvent(new Event('content:decrypted'));
  });
  const pending = page.locator('[data-media-pending]');
  const anchor = page.locator('#listener');
  try {
    await expect(pending).toHaveCount(2);
    expect(chunks).toEqual([]);
    await anchor.evaluate((el) => window.scrollBy({ top: el.getBoundingClientRect().top - 118, behavior: 'instant' }));
    await expect(page.locator('[data-audio-player] .audio-player-loading')).toContainText('Loading playlist');
    expect(chunks.some((url) => videoChunk.test(url))).toBe(false);
  } finally {
    release();
  }
  await expect(page.locator('.audio-player-song-item')).toHaveCount(8);
  await expect(page.locator('.audio-player-lrc p')).toHaveCount(3);
  await expect.poll(() => anchor.evaluate((el) => Math.abs(el.getBoundingClientRect().top - 118))).toBeLessThan(3);
  await page.locator('[data-video-player]').scrollIntoViewIfNeeded();
  const fullscreen = page.locator('.video-player').getByRole('button', { name: 'Full screen' });
  await expect(fullscreen.locator('svg')).toBeVisible();
  await expect(pending).toHaveCount(0);
  const video = page.locator('.video-player video');
  await video.evaluate((el) => {
    Object.defineProperties(el, {
      requestFullscreen: { value: undefined },
      webkitEnterFullscreen: {
        value: () => {
          el.dataset.attempted = 'true';
          throw new DOMException('Waiting for metadata', 'InvalidStateError');
        },
      },
    });
  });
  await fullscreen.click();
  await expect(video).toHaveAttribute('data-attempted', 'true');
  await expect(fullscreen).toBeEnabled();
});
