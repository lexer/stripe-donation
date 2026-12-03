import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './test/ui-e2e',
  testMatch: 'stripe-browser-proof.test.ts',
  workers: 1,
  timeout: 90000,
  expect: { timeout: 45000 },
  use: {
    baseURL: 'http://127.0.0.1:4175',
    browserName: 'chromium',
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
  webServer: [
    {
      command: 'pnpm --dir ../backend proof:serve',
      url: 'http://127.0.0.1:4176/readyz',
      timeout: 45000,
    },
    {
      command: 'pnpm exec vite --host 127.0.0.1 --port 4175 --strictPort',
      env: { BACKEND_URL: 'http://127.0.0.1:4176' },
      url: 'http://127.0.0.1:4175/test/tooling/stripe-proof.html',
    },
  ],
});
