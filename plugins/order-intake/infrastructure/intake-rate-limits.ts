import { canonicalClientAddress, RateLimiter, type RateLimitPolicyName } from '@cod/plugin-rate-limit';
import type { IntakeHoldReason } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { INTAKE_BUCKET_HOLD_REASONS } from '../domain/constants';
import type { IntakeScope } from '../domain/intake';
import type { IntakeBucketsPort } from '../domain/ports/intake-guards.port';

/** One bucket a submit is counted in: its policy, its key and the hold reason when it is empty. */
interface IntakeBucket {
  readonly policy: RateLimitPolicyName;
  readonly key: string;
  readonly reason: IntakeHoldReason;
}

/**
 * The client buckets of one submit (D3410); every key starts with the store, so stores never share a bucket. The IP
 * is keyed as the platform limiter keys it (D3443: an IPv6 client by its /64), and a value that is no address skips
 * the IP bucket.
 */
function clientBucketsOf(scope: IntakeScope, deviceId: string, clientIp: string | null): IntakeBucket[] {
  const device: IntakeBucket = {
    policy: 'storefront-intake-device',
    key: `${scope.storeId}:${deviceId}`,
    reason: INTAKE_BUCKET_HOLD_REASONS.device,
  };
  const address = clientIp === null ? null : canonicalClientAddress(clientIp);
  if (address === null) return [device];
  const ip: IntakeBucket = {
    policy: 'storefront-intake-ip',
    key: `${scope.storeId}:${address}`,
    reason: INTAKE_BUCKET_HOLD_REASONS.ip,
  };
  return [device, ip];
}

/** The store's own bucket, shared by every buyer of the store (D3410). */
const storeBucketOf = (scope: IntakeScope): IntakeBucket => ({
  policy: 'storefront-intake-store',
  key: scope.storeId,
  reason: INTAKE_BUCKET_HOLD_REASONS.store,
});

/**
 * {@link IntakeBucketsPort} over the platform's token buckets (D3410, D3442): a submit takes one token from each
 * bucket it is counted in, and an empty one becomes a hold reason, never a 429 (ADR 0008 L40). The policies fail open
 * while Valkey is down, so an outage never holds an order.
 */
@Injectable()
export class IntakeRateLimits implements IntakeBucketsPort {
  constructor(private readonly limiter: RateLimiter) {}

  consumeClient(scope: IntakeScope, deviceId: string, clientIp: string | null): Promise<readonly IntakeHoldReason[]> {
    return this.overOf(clientBucketsOf(scope, deviceId, clientIp));
  }

  consumeStore(scope: IntakeScope): Promise<readonly IntakeHoldReason[]> {
    return this.overOf([storeBucketOf(scope)]);
  }

  private async overOf(buckets: readonly IntakeBucket[]): Promise<readonly IntakeHoldReason[]> {
    const decisions = await Promise.all(buckets.map(({ policy, key }) => this.limiter.consume(policy, key)));
    return buckets.filter((_bucket, index) => decisions[index]?.allowed === false).map(({ reason }) => reason);
  }
}
