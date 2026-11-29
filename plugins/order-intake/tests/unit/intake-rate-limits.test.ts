import type { RateLimiter, RateLimitPolicyName } from '@cod/plugin-rate-limit';
import { toBusinessId, toStoreId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { IntakeClient } from '../../domain/intake';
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

/** A buyer the storefront signed through key `test`, from `ip` when it named one. */
const clientAt = (ip: string | null): IntakeClient => ({ ip, signer: 'test' });

const ipBucketsOf = (asked: readonly string[]): string[] =>
  asked.filter((bucket) => bucket.startsWith('storefront-intake-ip='));

describe('the intake buckets (D3410, D3443)', () => {
  it('two addresses in one IPv6 /64 share an IP bucket', async () => {
    // Arrange
    const { limiter, asked } = recordingLimiter();
    const buckets = new IntakeRateLimits(limiter);

    // Act
    await buckets.consumeClient(SCOPE, 'device-1', clientAt('2001:db8:1:2::aaaa'));
    await buckets.consumeClient(SCOPE, 'device-2', clientAt('2001:db8:1:2:ffff:eeee:dddd:cccc'));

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
    await new IntakeRateLimits(limiter).consumeClient(SCOPE, 'device-1', clientAt('::ffff:198.51.100.7'));

    // Assert
    expect(ipBucketsOf(asked)).toEqual([`storefront-intake-ip=${SCOPE.storeId}:198.51.100.7`]);
  });

  it.each([
    ['names no address', null],
    ['names a value that is not an address', 'not-an-ip'],
  ])('keys the IP bucket by the signer and store when the request %s', async (_case, ip) => {
    // Arrange
    const { limiter, asked } = recordingLimiter();

    // Act
    await new IntakeRateLimits(limiter).consumeClient(SCOPE, 'device-1', clientAt(ip));

    // Assert
    expect(asked).toEqual([
      `storefront-intake-device=${SCOPE.storeId}:device-1`,
      `storefront-intake-ip=${SCOPE.storeId}:internal:test`,
    ]);
  });

  it('counts submits that rotate their device id and name no address in one IP bucket', async () => {
    // Arrange
    const { limiter, asked } = recordingLimiter();
    const buckets = new IntakeRateLimits(limiter);

    // Act
    await buckets.consumeClient(SCOPE, 'device-1', clientAt(null));
    await buckets.consumeClient(SCOPE, 'device-2', clientAt(null));

    // Assert
    expect(new Set(ipBucketsOf(asked))).toEqual(new Set([`storefront-intake-ip=${SCOPE.storeId}:internal:test`]));
    expect(ipBucketsOf(asked)).toHaveLength(2);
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
