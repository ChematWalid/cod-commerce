import { vendurePreset } from '@cod/config/vitest/vendure';
import { defineConfig } from 'vitest/config';

/** Unit and contract tests; the contract ones run the adapter against a fake carrier (`pnpm test`). */
export default defineConfig({
  ...vendurePreset,
  test: {
    ...vendurePreset.test,
    expect: { ...vendurePreset.test?.expect, requireAssertions: true },
  },
});
