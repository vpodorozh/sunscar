// Balance matrix (PHASE3 §P3-0): `npm run balance`. Kept out of `npm test` (vitest.config.ts includes tests/unit only).
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/balance/**/*.test.ts'],
    environment: 'node',
    testTimeout: 600_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
});
