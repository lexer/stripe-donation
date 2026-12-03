import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4173';
const backendPort = '4174';
const backendURL = `http://127.0.0.1:${backendPort}`;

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
    {
      command: 'node ../backend/dist/main.js',
      env: {
        DATABASE_URL: process.env.TEST_DATABASE_URL ?? '',
        PORT: backendPort,
        NODE_ENV: 'test',
        DONATION_E2E_ADMIN_PORT: '4177',
      },
      url: `${backendURL}/readyz`,
    },
    {
      command:
        'pnpm exec vite preview --host 127.0.0.1 --port 4173 --strictPort',
      env: { BACKEND_URL: backendURL },
      url: baseURL,
    },
  ],
});
