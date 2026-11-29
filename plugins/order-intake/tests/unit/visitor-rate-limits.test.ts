import { type RateLimitDecision, RateLimitedError, RateLimiter } from '@cod/plugin-rate-limit';
import { toBusinessId, toStoreId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { VisitorRateLimits } from '../../infrastructure/visitor-rate-limits';

const SCOPE = { businessId: toBusinessId('4100000000000000001'), storeId: toStoreId('4200000000000000001') };
const DEVICE = '00000000-0000-4000-8000-000000000001';
const ALLOWED: RateLimitDecision = { allowed: true, retryAfterSeconds: 0, exhausted: false };

/** A limiter that refuses `refused` and records each bucket it was asked for. */
function limiter(asked: string[][], refused?: string): RateLimiter {
  return {
    consume: (policy: string, key: string) => {
      asked.push([policy, key]);
      return Promise.resolve(policy === refused ? { allowed: false, retryAfterSeconds: 3, exhausted: true } : ALLOWED);
    },
  } as unknown as RateLimiter;
}

describe('the visitor buckets (D3477, #355)', () => {
  it('spends a page view against its device, its store and the whole platform', async () => {
    // Arrange
    const asked: string[][] = [];

    // Act
    await new VisitorRateLimits(limiter(asked)).consume('track', SCOPE, DEVICE);

    // Assert
    expect(asked).toEqual([
      ['storefront-track-device', `${SCOPE.storeId}:${DEVICE}`],
      ['storefront-visitor-store-all', SCOPE.storeId],
      ['storefront-visitor-platform', 'platform'],
    ]);
  });

  it('never spends the platform bucket on a beacon, which writes no row', async () => {
    // Arrange
    const asked: string[][] = [];

    // Act
    await new VisitorRateLimits(limiter(asked)).consume('beacon', SCOPE, DEVICE);

    // Assert
    expect(asked.map(([policy]) => policy)).toEqual(['storefront-beacon-device', 'storefront-visitor-store-all']);
  });

  it('refuses a page view with the wait once the platform is over its cap', async () => {
    // Act
    const refused = new VisitorRateLimits(limiter([], 'storefront-visitor-platform')).consume('track', SCOPE, DEVICE);

    // Assert
    await expect(refused).rejects.toBeInstanceOf(RateLimitedError);
    await expect(refused).rejects.toMatchObject({ retryAfterSeconds: 3 });
  });
});
