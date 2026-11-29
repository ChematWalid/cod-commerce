import { RateLimitedError, RateLimiter } from '@cod/plugin-rate-limit';
import { Injectable } from '@nestjs/common';
import type { IntakeScope } from '../domain/intake';
import type { AbandonedStoreBucketPort } from '../domain/ports/abandoned-checkout-store.port';

/**
 * {@link AbandonedStoreBucketPort} over the platform's token buckets (D3471): `storefront-abandoned-store-all`, keyed
 * by the store alone, so client-chosen device ids and many buyer addresses together still write at most its capacity
 * of sends a minute into one store. An empty bucket throws {@link RateLimitedError}, which the route's
 * `RateLimitedFilter` answers with 429 and `Retry-After`, as `@RateLimit` does.
 */
@Injectable()
export class AbandonedStoreBucket implements AbandonedStoreBucketPort {
  constructor(private readonly limiter: RateLimiter) {}

  async consume(scope: IntakeScope): Promise<void> {
    const decision = await this.limiter.consume('storefront-abandoned-store-all', scope.storeId);
    if (!decision.allowed) throw new RateLimitedError(decision.retryAfterSeconds);
  }
}
