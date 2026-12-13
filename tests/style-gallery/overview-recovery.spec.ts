import { expect, type Page, test } from '@playwright/test';

test.skip(process.env.GALLERY_SCROLL_FIXTURE !== '1', 'Requires the opt-in long catalog');

const overview = '/image-style-prompt-gallery/examples';
const routePattern = '**/api/style-gallery/overview-page?**';

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/*', (route) => {
    const request = route.request();
    if (request.resourceType() === 'image') {
      return route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="960"/>',
      });
    }
    return new URL(request.url()).hostname === '127.0.0.1' && !request.url().includes('/api/live2d')
      ? route.continue()
      : route.abort();
  });
});

async function interrupt(page: Page) {
  const requests: (string | null)[] = [];
  let release = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(routePattern, async (route) => {
    requests.push(new URL(route.request().url()).searchParams.get('offset'));
    if (requests.length === 1) return route.fulfill({ status: 503 });
    await pending;
    return route.continue();
  });
  return { requests, release };
}

test('a failed append offers a local retry and keeps the existing source stacks', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { requests, release } = await interrupt(page);
  await page.goto(overview);
  const grid = page.locator('[data-gallery-layout]');
  const cards = grid.locator(':scope > figure');
  await expect(cards).toHaveCount(24);
  const first = await cards.first().elementHandle();
  const retry = page.getByRole('button', { name: '加载失败，重试' });
  try {
    await page.getByRole('button', { name: '加载更多结果' }).scrollIntoViewIfNeeded();
    await expect(retry).toBeVisible();
    await expect(retry).toBeInViewport({ ratio: 0.9 });
    await expect(cards).toHaveCount(24);
    expect(requests).toEqual(['24']);
    await retry.press('Enter');
    const loading = page.getByRole('button', { name: '加载中...' });
    await expect(loading).toBeFocused();
    await expect(loading).toHaveAttribute('aria-busy', 'true');
    await loading.press('Enter');
    await expect.poll(() => requests.length).toBe(2);
  } finally {
    release();
  }
  await expect(cards).toHaveCount(48);
  expect(await first?.evaluate((el) => el.isConnected)).toBe(true);
  expect(new Set(await cards.evaluateAll((nodes) => nodes.map((el) => el.id))).size).toBe(48);
  expect(requests).toEqual(['24', '24']);
  expect(await page.pageErrors()).toEqual([]);
});

test('an interrupted full index stops loading until retry and never displays partial matches', async ({ page }) => {
  const { requests, release } = await interrupt(page);
  await page.goto(`/en${overview}`);
  const section = page.getByRole('region', { name: 'Generated example overview' });
  const group = section.getByRole('button', { name: 'Group by source' });
  const retry = section.getByRole('button', { name: 'Retry loading' });
  const cards = section.locator('[data-gallery-layout] > figure');
  await expect(cards).toHaveCount(24);
  try {
    await group.click();
    await expect(retry).toBeVisible();
    await expect(section.locator('[aria-busy="true"]')).toHaveCount(0);
    await expect(cards).toHaveCount(0);
    expect(requests).toEqual(['all']);
    await retry.click();
    await expect(section.getByRole('status').filter({ hasText: 'Loading...' })).toBeVisible();
    await expect(cards).toHaveCount(0);
  } finally {
    release();
  }
  await expect(group).toHaveAttribute('aria-pressed', 'false');
  await expect(cards.first()).toBeVisible();
  await expect(retry).toHaveCount(0);
  expect(requests).toEqual(['all', 'all']);
  expect(await page.pageErrors()).toEqual([]);
});

test('a superseded append and a failed filter cannot block normal browsing', async ({ page }) => {
  const requests: (string | null)[] = [];
  let release = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(routePattern, async (route) => {
    const offset = new URL(route.request().url()).searchParams.get('offset');
    requests.push(offset);
    if (offset === 'all') return route.fulfill({ status: 503 });
    if (requests.length === 1) await pending;
    return route.continue();
  });
  await page.goto(`/ja${overview}`);
  const section = page.getByRole('region', { name: 'Generated example overview' });
  const group = section.getByRole('button', { name: '同じ元画像をまとめる' });
  const more = section.getByRole('button', { name: 'さらに検索結果を読み込み' });
  const retry = section.getByRole('button', { name: '再読み込み', exact: true });
  const cards = section.locator('[data-gallery-layout] > figure');
  try {
    await more.scrollIntoViewIfNeeded();
    await expect.poll(() => requests).toEqual(['24']);
    await group.click();
    await expect(retry).toBeVisible();
    await group.click();
    await expect(retry).toHaveCount(0);
    await expect(cards).toHaveCount(24);
  } finally {
    release();
  }
  await more.scrollIntoViewIfNeeded();
  await expect(cards).toHaveCount(48);
  expect(requests).toEqual(['24', 'all', '24']);
  expect(new Set(await cards.evaluateAll((nodes) => nodes.map((el) => el.id))).size).toBe(48);
  expect(await page.pageErrors()).toEqual([]);
});
