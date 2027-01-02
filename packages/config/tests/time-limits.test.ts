import { describe, expect, it } from 'vitest';
import config from '../vitest.config';

describe('the time limits of this package', () => {
  it('are the same for a test and for the hook that loads what it needs', () => {
    expect(config.test?.testTimeout).toBeGreaterThanOrEqual(300_000);
    expect(config.test?.hookTimeout).toBe(config.test?.testTimeout);
  });
});
