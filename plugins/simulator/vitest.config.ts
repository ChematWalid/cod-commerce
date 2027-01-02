import { vendurePreset } from '@cod/config/vitest/vendure';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  ...vendurePreset,
  test: {
    ...vendurePreset.test,
    setupFiles: ['tests/setup-env.ts'],
    expect: { ...vendurePreset.test?.expect, requireAssertions: true },
  },
});
