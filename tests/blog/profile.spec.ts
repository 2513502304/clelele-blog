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

test('navigation retains each decoded profile, refreshes expired data and rechecks the edit action', async ({ page }) => {
  const now = Date.now();
  await page.clock.setFixedTime(now);
  let reads = 0;
  let owner = true;
  let denied = false;
  await page.route('**/api/site-assets/avatar*', (route) => route.fulfill(avatar));
  // Astro's development router also renders the destination in a temporary
  // iframe for CSS discovery. Only the actual reader shares the page cache.
  await page.route('**/api/site-profile', (route) => {
    if (route.request().frame() !== page.mainFrame()) return route.fulfill({ json: refreshed });
    return route.fulfill({ json: { ...refreshed, name: `Reader ${++reads}` } });
  });
  await page.route('**/api/site-profile/access', (route) => {
    if (route.request().frame() === page.mainFrame()) denied ||= !owner;
    return route.fulfill({ status: owner ? 200 : 403 });
  });
  await page.goto('/en/post/getting-started');
  const rail = page.locator('main .sidebar-profile');
  const drawer = page.locator('#mobile-drawer .sidebar-profile');
  const editors = page.locator('.sidebar-avatar a[href^="/admin?asset=avatar"]');
  await expect(rail.locator('.sidebar-name')).toHaveText('Reader 1');
  await expect(editors).toHaveCount(2);
  for (const [profile, slot] of [
    [rail, 'rail'],
    [drawer, 'drawer'],
  ] as const) {
    await profile.locator('img').evaluate((node, value) => node.setAttribute('data-original', value), slot);
  }
  owner = false;
  await page
    .locator('#site-header a:visible')
    .filter({ has: page.locator('img') })
    .click();
  await expect(page).toHaveURL(/\/en\/?$/);
  await expect.poll(() => denied).toBe(true);
  await expect(editors).toHaveCount(0);
  await expect(rail.locator('img')).toHaveAttribute('data-original', 'rail');
  await expect(drawer.locator('img')).toHaveAttribute('data-original', 'drawer');
  expect(reads).toBe(1);

  await page.clock.setFixedTime(now + 31_000);
  await page.goBack();
  await expect(rail.locator('.sidebar-name')).toHaveText('Reader 2');
  await expect(drawer.locator('.sidebar-name')).toHaveText('Reader 2');
  expect(reads).toBe(2);
  expect(await page.pageErrors()).toEqual([]);
});
