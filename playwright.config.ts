import { defineConfig, devices } from '@playwright/test';

const port = 4331;

export default defineConfig({
  testDir: './tests/live2d',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 2 : 0,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  outputDir: 'test-results/live2d',
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npm run dev -- --host 127.0.0.1 --port ${port}`,
    // Always render the neutral public profile for browser fixtures. A local HF
    // account must not change the initial avatar or trigger reads of the live profile.
    env: { ...process.env, BLOG_E2E: '1', LIVE2D_E2E: '1', HF_S3_ACCESS_KEY_ID: '' },
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
