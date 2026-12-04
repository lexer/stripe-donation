import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import solid from 'vite-plugin-solid';

export default defineConfig(({ mode }) => {
  const environment = loadEnv(
    mode,
    fileURLToPath(new URL('../', import.meta.url)),
    'STRIPE_PUBLISHABLE_KEY',
  );
  return {
    define: {
      'import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY': JSON.stringify(
        process.env.STRIPE_PUBLISHABLE_KEY ??
          environment.STRIPE_PUBLISHABLE_KEY ??
          '',
      ),
    },
    plugins: [solid()],
    server: {
      proxy: {
        '/api': {
          target: process.env.BACKEND_URL ?? 'http://127.0.0.1:3000',
          changeOrigin: false,
        },
      },
    },
    preview: {
      proxy: {
        '/api': {
          target: process.env.BACKEND_URL ?? 'http://127.0.0.1:3000',
          changeOrigin: false,
        },
      },
    },
  };
});
