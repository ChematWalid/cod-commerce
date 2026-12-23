import { quietly } from '@cod/shared';
import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { type Counter, metrics } from '@opentelemetry/api';
import { parseContext } from '@vendure/core';
import { RATE_LIMIT_DECISIONS_METRIC, RATE_LIMIT_METER_NAME } from '../domain/constants';
import type { RateLimitPolicyName } from '../domain/policies';
import { RateLimiter } from '../domain/rate-limiter';
import { ClientIpResolver } from './client-ip.resolver';
import { RATE_LIMIT_METADATA } from './rate-limit.metadata';
import { RateLimitedError } from './rate-limited.error';

/**
 * Takes a token for the policy named by `@RateLimit`, keyed by the client's address, and refuses when none is left.
 * A signed catalog read that names no buyer takes it from its key and store's `storefront-render` bucket (D3213).
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private decisions: Counter | undefined;

  constructor(
    private readonly reflector: Reflector,
    private readonly limiter: RateLimiter,
    private readonly clientIps: ClientIpResolver,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const policy = this.reflector.get<RateLimitPolicyName | undefined>(RATE_LIMIT_METADATA, context.getHandler());
    if (policy === undefined) {
      return true;
    }
    const { req } = parseContext(context);
    const limit = this.clientIps.limitKeyOf(req, policy);
    const decision = await this.limiter.consume(limit.policy, limit.key);
    // `policy` is the closed policy enum, never the key (an address); a 429 rate per policy is the abuse signal (S5).
    quietly(() => {
      this.decisions ??= metrics
        .getMeter(RATE_LIMIT_METER_NAME)
        .createCounter(RATE_LIMIT_DECISIONS_METRIC, { description: 'Rate limiter decisions by policy and result' });
      this.decisions.add(1, { policy: limit.policy, result: decision.allowed ? 'allowed' : 'denied' });
    });
    if (!decision.allowed) {
      throw new RateLimitedError(decision.retryAfterSeconds);
    }
    return true;
  }
}
