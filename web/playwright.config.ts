import { defineConfig } from '@playwright/test';
import { backendFixture } from './test/support/backend-fixture';

const baseURL = 'http://127.0.0.1:4173';

export default defineConfig({
  testDir: './test/ui-e2e',
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 45_000 },
  use: {
    baseURL,
    browserName: 'chromium',
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
  webServer: [
    backendFixture,
    {
      command:
        'pnpm exec vite preview --host 127.0.0.1 --port 4173 --strictPort',
      env: { BACKEND_URL: new URL(backendFixture.url).origin },
      url: baseURL,
    },
  ],
});
