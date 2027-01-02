import { defineConfig, mergeConfig } from 'vitest/config';
import { unitPreset } from './vitest/unit';

const HANG_LIMIT_MS = 300_000;

export default mergeConfig(
  unitPreset,
  defineConfig({ test: { testTimeout: HANG_LIMIT_MS, hookTimeout: HANG_LIMIT_MS } }),
);
