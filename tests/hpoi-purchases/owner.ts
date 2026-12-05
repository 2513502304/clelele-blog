import { createHmac } from 'node:crypto';
import type { Page } from '@playwright/test';

const secret = 'hpoi-local-e2e-session-secret-0000000000000000';
export async function login(page: Page, id = 1001, origin = 'http://127.0.0.1:4347') {
  const payload = Buffer.from(
    JSON.stringify({
      viewer: {
        id,
        login: 'synthetic-owner',
        avatarUrl: 'https://example.test/avatar.png',
        profileUrl: 'https://github.com/synthetic-owner',
      },
      expiresAt: Date.now() + 60_000,
    }),
  ).toString('base64url');
  const signature = createHmac('sha256', secret).update(payload).digest('base64url');
  await page
    .context()
    .addCookies([{ name: 'style_gallery_session', value: `${payload}.${signature}`, url: origin, httpOnly: true }]);
}
