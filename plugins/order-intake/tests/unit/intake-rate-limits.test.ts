import type { RateLimiter, RateLimitPolicyName } from '@cod/plugin-rate-limit';
import { toBusinessId, toStoreId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { IntakeRateLimits } from '../../infrastructure/intake-rate-limits';

const SCOPE = { businessId: toBusinessId('4100000000000000001'), storeId: toStoreId('4200000000000000001') };

/** A limiter that allows everything and records each bucket it was asked for as `policy=key`. */
function recordingLimiter(): { limiter: RateLimiter; asked: string[] } {
  const asked: string[] = [];
  const limiter = {
    consume: (policy: RateLimitPolicyName, key: string) => {
      asked.push(`${policy}=${key}`);
      return Promise.resolve({ allowed: true, retryAfterSeconds: 0, exhausted: false });
    },
  } as unknown as RateLimiter;
  return { limiter, asked };
}

const ipBucketsOf = (asked: readonly string[]): string[] =>
  asked.filter((bucket) => bucket.startsWith('storefront-intake-ip='));

describe('the intake buckets (D3410, D3443)', () => {
  it('two addresses in one IPv6 /64 share an IP bucket', async () => {
    // Arrange
    const { limiter, asked } = recordingLimiter();
    const buckets = new IntakeRateLimits(limiter);

    // Act
    await buckets.consumeClient(SCOPE, 'device-1', '2001:db8:1:2::aaaa');
    await buckets.consumeClient(SCOPE, 'device-2', '2001:db8:1:2:ffff:eeee:dddd:cccc');

    // Assert
    expect(ipBucketsOf(asked)).toEqual([
      `storefront-intake-ip=${SCOPE.storeId}:2001:db8:1:2::/64`,
      `storefront-intake-ip=${SCOPE.storeId}:2001:db8:1:2::/64`,
    ]);
  });

  it('keys an IPv4-mapped address as the IPv4 it wraps', async () => {
    // Arrange
    const { limiter, asked } = recordingLimiter();

    // Act
    await new IntakeRateLimits(limiter).consumeClient(SCOPE, 'device-1', '::ffff:198.51.100.7');

    // Assert
    expect(ipBucketsOf(asked)).toEqual([`storefront-intake-ip=${SCOPE.storeId}:198.51.100.7`]);
  });

  it('skips the IP bucket for a value that is not an address', async () => {
    // Arrange
    const { limiter, asked } = recordingLimiter();

    // Act
    await new IntakeRateLimits(limiter).consumeClient(SCOPE, 'device-1', 'not-an-ip');

    // Assert
    expect(asked).toEqual([`storefront-intake-device=${SCOPE.storeId}:device-1`]);
  });

  it('counts the store bucket under the store id alone', async () => {
    // Arrange
    const { limiter, asked } = recordingLimiter();

    // Act
    await new IntakeRateLimits(limiter).consumeStore(SCOPE);

    // Assert
    expect(asked).toEqual([`storefront-intake-store=${SCOPE.storeId}`]);
  });
});
