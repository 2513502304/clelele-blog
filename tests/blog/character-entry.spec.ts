import { expect, type Page, test } from '@playwright/test';

const widgetScript = /\/Live2DWidget\./;

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    return url.hostname === '127.0.0.1' && !url.pathname.startsWith('/api/') ? route.continue() : route.abort();
  });
});

function trackWidget(page: Page) {
  const scripts: string[] = [];
  page.on('request', (request) => {
    if (request.resourceType() === 'script' && widgetScript.test(request.url())) scripts.push(request.url());
  });
  return scripts;
}

async function openCode(page: Page) {
  await page.evaluate(() => {
    const detail = { code: '42', codeHTML: '42', language: 'text', preClassName: '', codeClassName: '', preStyle: '' };
    window.dispatchEvent(new CustomEvent('open-code-fullscreen', { detail }));
  });
  await expect(page.getByRole('dialog', { name: 'Full screen' })).toBeVisible();
}

test('mobile keeps the controls dormant across a viewer and accepts one wake while the script loads', async ({ page }) => {
  const requests = trackWidget(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(widgetScript, async (route) => {
    await held;
    await route.continue();
  });
  const wake = page.locator('.live2d-wake');
  try {
    await page.goto('/en/', { waitUntil: 'domcontentloaded' });
    await expect(wake).toHaveAccessibleName('Show Live2D character');
    await openCode(page);
    await expect(wake).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(wake).toBeVisible();
    expect(requests).toEqual([]);
    await wake.press('Enter');
    await expect(wake).toHaveAccessibleName('Loading character…');
    await expect(wake).toHaveAttribute('aria-busy', 'true');
    await wake.press('Enter');
    await expect.poll(() => requests.length).toBe(1);
  } finally {
    release();
  }
  await expect(page.locator('.live2d-root')).toHaveCount(1);
  await expect(wake).toHaveCount(0);
  expect(requests).toHaveLength(1);
});

test('crossing the mobile breakpoint loads the desktop controls only once', async ({ page }) => {
  const requests = trackWidget(page);
  await page.goto('/');
  await page.setViewportSize({ width: 768, height: 844 });
  await expect(page.locator('.live2d-wake')).toBeVisible();
  expect(requests).toEqual([]);
  await page.setViewportSize({ width: 1024, height: 844 });
  await expect(page.locator('.live2d-root')).toHaveCount(1);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.setViewportSize({ width: 1280, height: 844 });
  await expect(page.locator('.live2d-root')).toHaveCount(1);
  expect(requests).toHaveLength(1);
});

test('a saved hidden character waits for a visitor on desktop and respects the always-visible focus policy', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('live2d-preferences', JSON.stringify({ version: 1, hidden: true, displayPolicy: 'always-visible' }));
  });
  const requests = trackWidget(page);
  await page.setViewportSize({ width: 1280, height: 844 });
  await page.goto('/en/');
  const wake = page.locator('.live2d-wake');
  await expect(wake).toHaveAttribute('data-live2d-policy', 'always-visible');
  await openCode(page);
  await wake.focus();
  await expect(wake).toBeFocused();
  expect(requests).toEqual([]);
  await wake.press('Enter');
  await expect(page.locator('.live2d-root')).toHaveAttribute('data-live2d-policy', 'always-visible');
  await expect(page.getByRole('dialog', { name: 'Full screen' })).toBeVisible();
  expect(requests).toHaveLength(1);
});

test('retry a failed controls download without reloading the page', async ({ page }) => {
  await page.route(widgetScript, (route) => route.abort(), { times: 1 });
  await page.goto('/en/');
  await page.locator('main').evaluate((node) => node.setAttribute('data-original', 'true'));
  const wake = page.locator('.live2d-wake');
  await wake.click();
  await expect(wake).toHaveAccessibleName('Retry');
  await wake.click();
  await expect(page.locator('.live2d-root')).toHaveCount(1);
  await expect(page.locator('main')).toHaveAttribute('data-original', 'true');
  expect(await page.pageErrors()).toEqual([]);
});

test('persistent failures explain the reload action and leave the page usable', async ({ page }) => {
  await page.route(widgetScript, (route) => route.abort());
  await page.goto('/en/');
  const wake = page.locator('.live2d-wake');
  await wake.click();
  await expect(wake).toHaveAccessibleName('Retry');
  await wake.click();
  await expect(wake).toHaveAccessibleName('Reload page to retry Live2D');
  await expect(wake).toHaveText('Reload page to retry Live2D');
  await Promise.all([page.waitForEvent('load'), wake.click()]);
  await expect(wake).toHaveAccessibleName('Show Live2D character');
});
