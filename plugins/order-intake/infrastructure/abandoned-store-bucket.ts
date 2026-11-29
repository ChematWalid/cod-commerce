import { RateLimitedError, RateLimiter, type RateLimitPolicyName } from '@cod/plugin-rate-limit';
import { Injectable } from '@nestjs/common';
import type { IntakeScope } from '../domain/intake';
import type { AbandonedStoreBucketPort } from '../domain/ports/abandoned-checkout-store.port';
import { PLATFORM_BUCKET_KEY } from '../domain/visitor-constants';

/**
 * {@link AbandonedStoreBucketPort} over the platform's token buckets (D3471): `storefront-abandoned-store-all`, keyed
 * by the store alone, so client-chosen device ids and many buyer addresses together still write at most its capacity
 * of sends a minute into one store; then `storefront-abandoned-platform`, one bucket for every store (#355), so the
 * stores' caps added up cannot outrun the shared disk. An empty bucket throws {@link RateLimitedError}, which the route's
 * `RateLimitedFilter` answers with 429 and `Retry-After`, as `@RateLimit` does.
 */
@Injectable()
export class AbandonedStoreBucket implements AbandonedStoreBucketPort {
  constructor(private readonly limiter: RateLimiter) {}

  async consume(scope: IntakeScope): Promise<void> {
    await this.take('storefront-abandoned-store-all', scope.storeId);
    await this.take('storefront-abandoned-platform', PLATFORM_BUCKET_KEY);
  }

  private async take(policy: RateLimitPolicyName, key: string): Promise<void> {
    const decision = await this.limiter.consume(policy, key);
    if (!decision.allowed) throw new RateLimitedError(decision.retryAfterSeconds);
  }
}
