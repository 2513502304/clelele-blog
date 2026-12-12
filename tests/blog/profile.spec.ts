import { expect, test } from '@playwright/test';

const refreshed = {
  version: 1,
  revision: 'refreshed',
  name: '海边',
  signature: 'Sailing',
  links: [],
  assets: { avatar: `images/${'c'.repeat(64)}.webp` },
};
const avatar = {
  body: '<svg xmlns="http://www.w3.org/2000/svg" width="72" height="72"><rect width="72" height="72" fill="pink"/></svg>',
  contentType: 'image/svg+xml',
};

test.beforeEach(async ({ page }) => {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    return url.hostname === '127.0.0.1' && !url.pathname.startsWith('/api/') ? route.continue() : route.abort();
  });
});

test('the background profile refresh preserves an already decoded avatar and its URL', async ({ page }) => {
  let release = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  const requests: string[] = [];
  await page.route('**/api/site-assets/avatar*', (route) => {
    requests.push(route.request().url());
    return route.fulfill(avatar);
  });
  await page.route('**/api/site-profile', async (route) => {
    await pending;
    await route.fulfill({ json: refreshed });
  });
  const rail = page.locator('main .sidebar-profile');
  const image = rail.locator('.sidebar-avatar img');
  try {
    await page.goto('/en/', { waitUntil: 'domcontentloaded' });
    await expect(image).toHaveAttribute('src', '/api/site-assets/avatar');
    await expect(image).toHaveJSProperty('naturalWidth', 72);
    await image.evaluate((node) => node.setAttribute('data-test-original', 'true'));
  } finally {
    release();
  }
  await expect(rail.locator('.sidebar-name')).toHaveText(refreshed.name);
  await expect(rail.locator('.sidebar-identity-copy')).toHaveAttribute('aria-busy', 'false');
  await expect(image).toHaveAttribute('data-test-original', 'true');
  await expect(image).toHaveJSProperty('naturalWidth', 72);
  expect(new Set(requests).size).toBe(1);
  expect(await page.pageErrors()).toEqual([]);
});

test('a missing initial avatar can recover once using the refreshed revision', async ({ page }) => {
  const requests: string[] = [];
  await page.route('**/api/site-assets/avatar*', async (route) => {
    const url = new URL(route.request().url());
    requests.push(url.search);
    if (url.searchParams.get('v') === refreshed.revision) return route.fulfill(avatar);
    return route.abort();
  });
  await page.route('**/api/site-profile', (route) => route.fulfill({ json: refreshed }));
  await page.goto('/');
  const rail = page.locator('main .sidebar-profile');
  await expect(rail.locator('.sidebar-name')).toHaveText(refreshed.name);
  await expect(rail.locator('.sidebar-avatar img')).toHaveJSProperty('naturalWidth', 72);
  expect(new Set(requests).size).toBe(2);
  await expect(rail.locator('.sidebar-monogram')).toHaveCount(0);
  expect(await page.pageErrors()).toEqual([]);
});
