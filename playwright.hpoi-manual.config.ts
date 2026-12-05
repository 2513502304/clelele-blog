import { defineConfig } from '@playwright/test';
import base from './playwright.hpoi-purchases.config';

/** Run the real owner routes and multipart uploads against an isolated, in-memory object store. */
export default defineConfig({
  ...base,
  testDir: './tests/hpoi-manual',
  outputDir: 'test-results/hpoi-manual',
  use: { ...base.use, baseURL: 'http://127.0.0.1:4348' },
  webServer: {
    command: 'node --import ./tests/hpoi-manual/storage.mjs node_modules/astro/astro.js dev --host 127.0.0.1 --port 4348',
    url: 'http://127.0.0.1:4348',
    reuseExistingServer: false,
    env: {
      SITE_ADMIN_GITHUB_ID: '1001',
      STYLE_GALLERY_SESSION_SECRET: 'hpoi-local-e2e-session-secret-0000000000000000',
      STYLE_GALLERY_GITHUB_CLIENT_ID: 'local-test',
      STYLE_GALLERY_GITHUB_CLIENT_SECRET: 'local-test',
      STYLE_GALLERY_GITHUB_REDIRECT_URI: 'http://127.0.0.1:4348/api/style-gallery/auth/github/callback',
      HPOI_PURCHASES_COOKIE: '',
      HPOI_COOKIE: '',
      HF_S3_ENDPOINT: 'https://manual-figure-fixture.invalid',
      HF_S3_BUCKET: 'public-fixture',
      HPOI_PURCHASES_BUCKET: 'private-fixture',
      HF_S3_ACCESS_KEY_ID: 'local-test',
      HF_S3_SECRET_ACCESS_KEY: 'local-test',
      LIVE2D_E2E: '1',
    },
  },
});
