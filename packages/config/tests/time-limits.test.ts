import { describe, expect, it } from 'vitest';
import type { ViteUserConfig } from 'vitest/config';
import merged from '../vitest.config';

const { test: limits }: ViteUserConfig = merged;

describe('the time limits of this package', () => {
  it('are the same for a test and for the hook that loads what it needs', () => {
    expect(limits?.testTimeout).toBeGreaterThanOrEqual(300_000);
    expect(limits?.hookTimeout).toBe(limits?.testTimeout);
  });
});
