export const backendFixture = {
  command: 'node ../backend/dist/main.js',
  env: {
    DATABASE_URL: process.env.TEST_DATABASE_URL ?? '',
    PORT: '4174',
    STRIPE_LIVE_MODE: 'false',
  },
  url: 'http://127.0.0.1:4174/readyz',
};
