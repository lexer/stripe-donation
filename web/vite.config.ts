import { defineConfig } from 'vite';
import solid from 'vite-plugin-solid';

export default defineConfig({
  plugins: [solid()],
  server: {
    proxy: {
      '/api': process.env.BACKEND_URL ?? 'http://127.0.0.1:3000',
    },
  },
});
