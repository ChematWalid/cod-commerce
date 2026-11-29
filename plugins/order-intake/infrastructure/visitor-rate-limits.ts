import { RateLimitedError, RateLimiter, type RateLimitPolicyName } from '@cod/plugin-rate-limit';
import { Injectable } from '@nestjs/common';
import type { IntakeScope } from '../domain/intake';
import type { VisitorBucketsPort } from '../domain/ports/visitor.port';
import type { VisitorKind } from '../domain/visitor';
import { PLATFORM_BUCKET_KEY } from '../domain/visitor-constants';

/** The per-device policy of each visitor route (D3410): page views 30 a minute, beacons 6. */
const DEVICE_POLICIES = {
  track: 'storefront-track-device',
  beacon: 'storefront-beacon-device',
} as const satisfies Record<VisitorKind, RateLimitPolicyName>;

/**
 * {@link VisitorBucketsPort} over the platform's token buckets (D3410, D3477). A hit takes one token of its device's
 * bucket, keyed `${storeId}:${deviceId}` (`@RateLimit` keys by client address only), then one of its store's
 * `storefront-visitor-store-all` bucket, which caps what client-chosen device ids can push into one store's live set
 * and stream; a page view then takes one of the platform's `storefront-visitor-platform` bucket (#355), which bounds
 * the rows the flush writes however many stores a flood spreads over. An empty bucket throws {@link RateLimitedError}, which the route's `RateLimitedFilter` answers with 429
 * and `Retry-After`. Every policy fails open: during an outage the buffer drops the hit anyway.
 */
@Injectable()
export class VisitorRateLimits implements VisitorBucketsPort {
  constructor(private readonly limiter: RateLimiter) {}

  async consume(kind: VisitorKind, scope: IntakeScope, deviceId: string): Promise<void> {
    await this.take(DEVICE_POLICIES[kind], `${scope.storeId}:${deviceId}`);
    await this.take('storefront-visitor-store-all', scope.storeId);
    // Only page views reach the stream and the tables (D3482); a beacon only marks the device live.
    if (kind === 'track') await this.take('storefront-visitor-platform', PLATFORM_BUCKET_KEY);
  }

  private async take(policy: RateLimitPolicyName, key: string): Promise<void> {
    const decision = await this.limiter.consume(policy, key);
    if (!decision.allowed) throw new RateLimitedError(decision.retryAfterSeconds);
  }
}
