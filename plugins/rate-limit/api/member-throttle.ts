import type { BusinessId } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { RateLimitPolicyName } from '../domain/policies';
import { RateLimiter } from '../domain/rate-limiter';
import { RateLimitedError } from './rate-limited.error';

export interface ThrottledMember {
  readonly businessId: BusinessId;
  readonly userId: string;
}

const rateLimited = (retryAfterSeconds: number): Error => new RateLimitedError(retryAfterSeconds);

/** Spends a policy's budget of one member; over it, throws the refusal the caller names. */
@Injectable()
export class MemberThrottle {
  constructor(private readonly limiter: RateLimiter) {}

  async spend(
    policy: RateLimitPolicyName,
    { businessId, userId }: ThrottledMember,
    refusalOf: (retryAfterSeconds: number) => Error = rateLimited,
  ): Promise<void> {
    const decision = await this.limiter.consume(policy, `${businessId}:${userId}`);
    if (!decision.allowed) throw refusalOf(decision.retryAfterSeconds);
  }
}
