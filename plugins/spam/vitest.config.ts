import { vendurePreset } from '@cod/config/vitest/vendure';
import { defineConfig } from 'vitest/config';

/** Unit tests: the domain, the use cases with fakes and the plugin metadata (`pnpm test`). */
export default defineConfig({
  ...vendurePreset,
  test: {
    ...vendurePreset.test,
    setupFiles: ['tests/setup-env.ts'],
    expect: { ...vendurePreset.test?.expect, requireAssertions: true },
  },
});
