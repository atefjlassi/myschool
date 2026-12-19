import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // `server-only` throws outside a React Server environment; tests run server modules directly.
      'server-only': fileURLToPath(new URL('./test/server-only-stub.ts', import.meta.url)),
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./test/setup.ts'],
    // Generous timeouts and half the cores: dynamic imports and jsdom renders timed out under full load.
    testTimeout: 15_000,
    hookTimeout: 15_000,
    maxWorkers: '50%',
    include: ['src/**/*.test.{ts,tsx}'],
    exclude: ['e2e/**', 'node_modules/**', '.next/**'],
    // next-intl's ESM build imports `next/server` without an extension: let Vite resolve it.
    server: { deps: { inline: ['next-intl'] } },
  },
});
