import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import sharp from 'sharp';
import { login } from '../hpoi-purchases/owner';

async function mockCollection(page: Page) {
  await page.route(/\/api\/hpoi\?/, (route) =>
    route.fulfill({
      headers: { 'x-hpoi-image-policy': 'original-v2' },
      json: {
        next: null,
        items: [],
        meta: {
          profile: { name: '测试', userId: '1', profileUrl: 'https://www.hpoi.net/user/1', stats: {} },
          warnings: [],
          fetchedAt: new Date().toISOString(),
        },
      },
    }),
  );
}

test('private purchase with photo can be edited, published, found and withdrawn', async ({ page, request }) => {
  expect((await request.get('/api/hpoi/manual?manage=1')).status()).toBe(404);
  expect((await request.post('/api/hpoi/manual')).status()).toBe(404);
  const bookmark = '/hpoi/admin?manual=1&entry=1328ede8-520d-48fa-b60d-b8197553f4a8';
  const loginRedirect = await request.get(bookmark, { maxRedirects: 0 });
  expect(loginRedirect.status()).toBe(302);
  expect(new URL(loginRedirect.headers().location, 'http://127.0.0.1:4348').searchParams.get('returnTo')).toBe(bookmark);
  await login(page, 1001, 'http://127.0.0.1:4348');
  expect((await page.request.post('/api/hpoi/manual', { headers: { origin: 'https://other.example.test' } })).status()).toBe(
    403,
  );
  const title = `测试工作室原型 ${randomUUID().slice(0, 8)}`;
  await mockCollection(page);
  await page.goto('/hpoi');
  const manage = page.locator('button[data-manual-manage]');
  await expect(manage).toHaveAccessibleName('管理手录藏品');
  const search = page.getByRole('searchbox');
  const [buttonBox, searchBox] = await Promise.all([manage.boundingBox(), search.boundingBox()]);
  if (!buttonBox || !searchBox) throw new Error('Missing collection toolbar');
  expect(Math.abs(buttonBox.y + buttonBox.height / 2 - searchBox.y - searchBox.height / 2)).toBeLessThan(2);
  expect(buttonBox.x).toBeGreaterThanOrEqual(searchBox.x + searchBox.width);
  await manage.click();
  await expect(page.getByRole('dialog', { name: '手录藏品' })).toBeVisible();
  await page.getByLabel('商品名称（必填）').fill(title);
  await page.keyboard.press('Escape');
  await expect(page.getByText('还有未保存的修改。')).toBeVisible();
  await page.getByRole('button', { name: '继续编辑' }).click();
  await expect(page.getByLabel('商品名称（必填）')).toHaveValue(title);
  const kind = page.getByLabel('制作类型');
  expect((await kind.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await kind.selectOption('3D 打印');
  await page.getByLabel('购买渠道').fill('仅本人可见的测试店铺');
  await page.getByLabel('入手日期').fill('2026-12-01');
  await page.getByLabel('入手金额').fill('108.50');
  await page.getByLabel('商品或订单链接').fill('https://example.test/private-order');
  const file = await sharp({ create: { width: 18, height: 26, channels: 3, background: '#8a6' } })
    .png()
    .toBuffer();
  await page.getByLabel('参考照片文件').setInputFiles({ name: '测试原型.png', mimeType: 'image/png', buffer: file });
  await expect(page.getByAltText('测试原型.png')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('button', { name: '保存藏品' }).click();
  await expect(page.getByText('已保存，仅本人可见。')).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/hpoi');
  const id = new URL(page.url()).searchParams.get('entry');
  expect(id).toBeTruthy();
  const photo = await page.getByAltText('照片 1').getAttribute('src');
  if (!photo) throw new Error('Missing saved photo URL');
  expect((await page.request.get(photo)).headers()['content-type']).toContain('image/webp');
  expect((await request.get(photo)).status()).toBe(404);
  const list = async () => (await (await request.get('/api/hpoi/manual')).json()).items;
  expect(await list()).not.toEqual(expect.arrayContaining([expect.objectContaining({ id })]));
  await page.reload();
  await expect(page.getByLabel('入手金额')).toHaveValue('108.50');
  await page.getByLabel('在收藏页展示').check();
  await page.getByRole('button', { name: '保存藏品' }).click();
  await expect(page.getByText('已保存，商品资料和照片已展示到收藏页。')).toBeVisible();
  const published = (await list()).find((f: { id: string }) => f.id === id);
  expect(Object.keys(published).sort()).toEqual(['description', 'id', 'kind', 'maker', 'photos', 'scale', 'state', 'title']);
  expect((await request.get(photo)).status()).toBe(200);
  const gate = Promise.withResolvers<void>();
  await page.route('**/api/hpoi/manual', async (route) => {
    await gate.promise;
    await route.continue();
  });
  await page.goto('/hpoi', { waitUntil: 'domcontentloaded' });
  const agenda = page.locator('.hpoi-agenda');
  try {
    await expect(agenda).toBeVisible();
    await expect(page.getByText('这个分类暂时没有收藏', { exact: true })).toHaveCount(0);
  } finally {
    gate.resolve();
  }
  await expect(page.getByText(title, { exact: true })).toBeVisible();
  await agenda.getByRole('button', { name: /日期待定/ }).click();
  await agenda.getByText(title, { exact: true }).click();
  await expect(agenda.getByText('3D 打印', { exact: true })).toBeVisible();
  await expect(agenda.getByAltText(title)).toHaveAttribute('src', photo);
  await agenda.getByRole('button', { name: /日期待定/ }).click();
  await page.getByText(title, { exact: true }).click();
  const edit = page.locator('details[open]').getByRole('button', { name: '管理手录藏品' });
  await edit.click();
  // The card is still connected when the dialog closes. Focus must survive its later removal.
  const refresh = Promise.withResolvers<void>();
  await page.route('**/api/hpoi/manual', async (route) => {
    if (route.request().method() === 'GET') await refresh.promise;
    await route.continue();
  });
  await page.getByLabel('在收藏页展示').uncheck();
  await page.getByRole('button', { name: '保存藏品' }).click();
  await expect(page.getByText('已保存，仅本人可见。')).toBeVisible();
  expect((await request.get(photo)).status()).toBe(404);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: '手录藏品' })).toHaveCount(0);
  try {
    await expect(manage).toBeFocused();
  } finally {
    refresh.resolve();
  }
  await expect(page.getByText(title, { exact: true })).toHaveCount(0);
  await expect(manage).toBeFocused();
  expect(new URL(page.url()).searchParams.has('manual')).toBe(false);
  await page.goto('/hpoi/admin#purchases');
  await expect(page.getByRole('button', { name: '收起本人购买信息' })).toBeVisible();
  await expect(page.getByText(title, { exact: true })).toBeVisible();
});

test('an uncertain save replays the same draft and a stale editor can inspect the saved version', async ({ page }) => {
  await login(page, 1001, 'http://127.0.0.1:4348');
  await mockCollection(page);
  await page.goto('/hpoi/admin?manual=1');
  await expect(page).toHaveURL(/\/hpoi\?manual=1$/);
  const title = `中断回执 ${randomUUID()}`;
  await page.getByLabel('商品名称（必填）').fill(title);
  await page.route(
    '**/api/hpoi/manual',
    async (route) => {
      expect((await route.fetch()).ok()).toBe(true);
      await route.abort('failed');
    },
    { times: 1 },
  );
  await page.getByRole('button', { name: '保存藏品' }).click();
  await expect(page.getByLabel('商品名称（必填）')).toBeDisabled();
  await expect(page.getByRole('button', { name: '撤回未保存修改' })).toBeDisabled();
  await page.getByRole('button', { name: '重新确认这次保存' }).click();
  await expect(page.getByText('已保存，仅本人可见。')).toBeVisible();
  const saved = (await (await page.request.get('/api/hpoi/manual?manage=1')).json()).items;
  expect(saved.filter((e: { title: string }) => e.title === title)).toHaveLength(1);
  const second = await page.context().newPage();
  await second.goto(page.url());
  await second.getByLabel('私人备注').fill('当前页面的备注');
  await page.getByLabel('私人备注').fill('已存入的备注');
  await page.getByRole('button', { name: '保存藏品' }).click();
  await expect(page.getByText('已保存，仅本人可见。')).toBeVisible();
  await second.getByRole('button', { name: '保存藏品' }).click();
  await expect(second.getByRole('link', { name: '在新标签查看已保存版本' })).toHaveAttribute('href', /entry=/);
  await expect(second.getByLabel('私人备注')).toHaveValue('当前页面的备注');
  await second.getByRole('button', { name: '放弃本页修改，载入已保存版本' }).click();
  await expect(second.getByLabel('私人备注')).toHaveValue('已存入的备注');
});
