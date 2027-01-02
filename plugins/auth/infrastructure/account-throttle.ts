import {
  ClientIpResolver,
  type ClientRequest,
  RateLimitedError,
  RateLimiter,
  type RateLimitPolicyName,
} from '@cod/plugin-rate-limit';
import { normalizeEmail } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { SECRET_HASHER } from '../application/tokens';
import { loginEmailKey, loginPairKey } from '../domain/login-throttle-keys';
import type { AccountLimitPolicy, AccountThrottlePort } from '../domain/ports/account-credentials.port';
import type { OperationContext } from '../domain/ports/operation-context';
import type { SecretHasherPort } from '../domain/ports/secret-hasher.port';

const NO_CLIENT: ClientRequest = { ip: undefined, headers: {} };

interface AccountKeys {
  readonly emailKey: string;
  readonly pairKey: string;
}

/** {@link AccountThrottlePort} on the shared limiter. An email only ever appears in a key as its HMAC. */
@Injectable()
export class AccountThrottle implements AccountThrottlePort {
  constructor(
    private readonly limiter: RateLimiter,
    private readonly clientIp: ClientIpResolver,
    @Inject(SECRET_HASHER) private readonly hasher: SecretHasherPort,
  ) {}

  async spendResetRequest(ctx: OperationContext, email: string): Promise<void> {
    const { emailKey, pairKey } = this.keysOf(ctx, email);
    await this.spend('reset-pair', pairKey);
    await this.spend('reset-account', emailKey);
  }

  spendForUser(policy: AccountLimitPolicy, userId: number): Promise<void> {
    return this.spend(policy, String(userId));
  }

  /**
   * The login takes a pair token before the password check (RL-1), so a drained pair would still refuse the
   * new password after the lockout is gone; one token back lets the next login reach the check (D605).
   */
  async clearLoginLockout(ctx: OperationContext, email: string): Promise<void> {
    const { pairKey } = this.keysOf(ctx, email);
    await this.limiter.refund('login-pair', pairKey);
    await this.limiter.clearLockout(pairKey);
  }

  private keysOf(ctx: OperationContext, email: string): AccountKeys {
    const ip = this.clientIp.resolve((ctx as unknown as RequestContext).req ?? NO_CLIENT);
    const emailKey = loginEmailKey(this.hasher, normalizeEmail(email));
    return { emailKey, pairKey: loginPairKey(emailKey, ip) };
  }

  private async spend(policy: RateLimitPolicyName, key: string): Promise<void> {
    const decision = await this.limiter.consume(policy, key);
    if (!decision.allowed) {
      throw new RateLimitedError(decision.retryAfterSeconds);
    }
  }
}
