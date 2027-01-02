import { RateLimitedError, RateLimiter } from '@cod/plugin-rate-limit';
import { CARRIER_LIMITS, type TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';

type Budget = (typeof CARRIER_LIMITS)['credentialChecks'];

@Injectable()
export class CarrierThrottle {
  constructor(private readonly limiter: RateLimiter) {}

  spendCredentialCheck({ businessId }: TenantScope): Promise<void> {
    return this.spend(CARRIER_LIMITS.credentialChecks, `carrier-credentials:${businessId}`);
  }

  spendPriceSync({ businessId }: TenantScope, accountId: string): Promise<void> {
    return this.spend(CARRIER_LIMITS.priceSyncs, `carrier-price-sync:${businessId}:${accountId}`);
  }

  private async spend(budget: Budget, key: string): Promise<void> {
    const decision = await this.limiter.consumeRule({ ...budget, outage: 'in-process' }, key);
    if (!decision.allowed) throw new RateLimitedError(decision.retryAfterSeconds);
  }
}
