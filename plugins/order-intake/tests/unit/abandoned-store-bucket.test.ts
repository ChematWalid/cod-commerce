import { type RateLimitDecision, RateLimitedError, RateLimiter } from '@cod/plugin-rate-limit';
import { toBusinessId, toStoreId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { AbandonedStoreBucket } from '../../infrastructure/abandoned-store-bucket';

const SCOPE = { businessId: toBusinessId('4100000000000000001'), storeId: toStoreId('4200000000000000001') };

/** A limiter that answers `decision` and records each bucket it was asked for. */
function limiterAnswering(decision: RateLimitDecision, asked: string[][]): RateLimiter {
  return {
    consume: (policy: string, key: string) => {
      asked.push([policy, key]);
      return Promise.resolve(decision);
    },
  } as unknown as RateLimiter;
}

describe('the abandoned store bucket (D3471)', () => {
  it('spends a token of the store-wide bucket keyed by the store alone, then one of the platform bucket', async () => {
    // Arrange
    const asked: string[][] = [];
    const bucket = new AbandonedStoreBucket(
      limiterAnswering({ allowed: true, retryAfterSeconds: 0, exhausted: false }, asked),
    );

    // Act
    await bucket.consume(SCOPE);

    // Assert
    expect(asked).toEqual([
      ['storefront-abandoned-store-all', SCOPE.storeId],
      ['storefront-abandoned-platform', 'platform'],
    ]);
  });

  it('throws a rate-limited error with the wait when the store is over its cap', async () => {
    // Arrange
    const bucket = new AbandonedStoreBucket(
      limiterAnswering({ allowed: false, retryAfterSeconds: 7, exhausted: true }, []),
    );

    // Act
    const refused = bucket.consume(SCOPE);

    // Assert
    await expect(refused).rejects.toBeInstanceOf(RateLimitedError);
    await expect(refused).rejects.toMatchObject({ retryAfterSeconds: 7 });
  });
});
