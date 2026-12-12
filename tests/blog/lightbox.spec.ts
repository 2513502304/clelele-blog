import { expect, test } from '@playwright/test';

test('readers can open images and adjust zoom when the preference store is blocked', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/api/**', (route) => route.abort());
  await page.addInitScript(() => {
    // Isolate the lightbox preference from the other islands on this page.
    for (const method of ['getItem', 'setItem'] as const) {
      const original = Storage.prototype[method];
      Storage.prototype[method] = function (key: string, value?: string) {
        if (key === 'image-lightbox-zoom-sensitivity') throw new DOMException('Storage blocked', 'SecurityError');
        return Reflect.apply(original, this, value === undefined ? [key] : [key, value]);
      };
    }
  });
  await page.goto('/post/markdown-features');
  const image = page.locator('.custom-content img.markdown-image[alt="示例图片"]');
  await image.scrollIntoViewIfNeeded();
  await expect(image).toHaveClass(/loaded/);
  await image.click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: '缩放灵敏度' }).click();
  const sensitivity = dialog.getByRole('slider', { name: '缩放灵敏度' });
  await expect(sensitivity).toHaveValue('0.55');
  await sensitivity.press('ArrowRight');
  await expect(sensitivity).toHaveValue('0.6');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect(errors).toEqual([]);
});
