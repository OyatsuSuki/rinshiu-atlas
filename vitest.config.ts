import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    alias: { 'cloudflare:workers': new URL('./tests/worker-runtime.ts', import.meta.url).pathname },
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
