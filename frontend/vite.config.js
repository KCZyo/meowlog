// frontend/vite.config.js
//
// During development the PHP API runs separately (php -S localhost:8080 -t api), so
// requests for /api/... are forwarded there. Because that server has api/ as its own
// web root, the leading /api has to be removed on the way - the query string
// (?meowlog_route=...) is carried over untouched by the proxy.
// The same proxy table is given to `vite preview`, so the built app can be smoke-tested
// exactly as it will sit next to api/ on the hosting.

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const phpApiProxy = {
  target: 'http://localhost:8080',
  changeOrigin: true,
  rewrite: (path) => path.replace(/^\/api(?=\/index\.php)/, ''),
};

export default defineConfig({
  plugins: [react()],
  // Vitest shares this config: jsdom for the component suite, matchers loaded
  // once. Tests live next to the code in src/__tests__/ - see issue #16.
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/__tests__/setup.js'],
    include: ['src/__tests__/**/*.test.jsx'],
  },
  server: {
    port: 5173,
    proxy: { '/api': phpApiProxy },
  },
  preview: {
    port: 4173,
    proxy: { '/api': phpApiProxy },
  },
});
