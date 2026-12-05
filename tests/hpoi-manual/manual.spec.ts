import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import sharp from 'sharp';
import { login } from '../hpoi-purchases/owner';

test('private purchase with photo can be edited, published, found and withdrawn', async ({ page, request }) => {
  expect((await request.get('/api/hpoi/manual?manage=1')).status()).toBe(404);
  expect((await request.post('/api/hpoi/manual')).status()).toBe(404);
  await login(page, 1001, 'http://127.0.0.1:4348');
  expect((await page.request.post('/api/hpoi/manual', { headers: { origin: 'https://other.example.test' } })).status()).toBe(
    403,
  );
  const title = `测试工作室原型 ${randomUUID().slice(0, 8)}`;
  await page.goto('/hpoi/admin?manual=1');
  await page.getByLabel('商品名称（必填）').fill(title);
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
  await page.goto('/hpoi');
  const agenda = page.locator('.hpoi-agenda');
  await agenda.getByRole('button', { name: /日期待定/ }).click();
  await agenda.getByText(title, { exact: true }).click();
  await expect(agenda.getByText('3D 打印', { exact: true })).toBeVisible();
  await expect(agenda.getByAltText(title)).toHaveAttribute('src', photo);
  await agenda.getByRole('button', { name: /日期待定/ }).click();
  await page.getByText(title, { exact: true }).click();
  const edit = page.locator('details[open]').getByRole('link', { name: '管理手录藏品' });
  await expect(edit).toHaveAttribute('href', `/hpoi/admin?manual=1&entry=${id}`);
  await edit.click();
  await page.getByLabel('在收藏页展示').uncheck();
  await page.getByRole('button', { name: '保存藏品' }).click();
  await expect(page.getByText('已保存，仅本人可见。')).toBeVisible();
  expect((await request.get(photo)).status()).toBe(404);
  await page.goto('/hpoi/admin#purchases');
  await expect(page.getByRole('button', { name: '收起本人购买信息' })).toBeVisible();
  await expect(page.getByText(title, { exact: true })).toBeVisible();
});
