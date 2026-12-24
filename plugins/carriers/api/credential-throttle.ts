import { RateLimitedError, RateLimiter } from '@cod/plugin-rate-limit';
import { CARRIER_LIMITS, type TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';

/** Caps the credential checks of one business: each may ask a carrier, for up to 10 s, whether a login works. */
@Injectable()
export class CredentialThrottle {
  constructor(private readonly limiter: RateLimiter) {}

  /** @throws RateLimitedError (429) past the business's budget. */
  async spend({ businessId }: TenantScope): Promise<void> {
    const rule = { ...CARRIER_LIMITS.credentialChecks, outage: 'in-process' } as const;
    const decision = await this.limiter.consumeRule(rule, `carrier-credentials:${businessId}`);
    if (!decision.allowed) throw new RateLimitedError(decision.retryAfterSeconds);
  }
}
