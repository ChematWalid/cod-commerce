import { RateLimit } from '@cod/plugin-rate-limit';
import { normalizeEmail } from '@cod/shared';
import { Inject } from '@nestjs/common';
import { Args, Mutation, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, CustomerService, Permission, type RequestContext, Transaction } from '@vendure/core';
import { ACCOUNT_IDENTITY, ACCOUNT_THROTTLE } from '../application/tokens';
import type { AccountThrottlePort } from '../domain/ports/account-credentials.port';
import type { AccountIdentityPort } from '../domain/ports/account-identity.port';
import { operationOf } from './operation';

interface SuccessResult {
  readonly success: boolean;
}

const SUCCESS: SuccessResult = { success: true };

/**
 * Shadows the Shop API `requestPasswordReset` (D21). For an administrator the stock one stores a plaintext token,
 * publishes `PasswordResetEvent` and then fails for want of a customer, which also reveals that the email exists.
 * An administrator's email now gets the answer of an unknown one; customers keep the stock behaviour. Every email
 * also spends the limits of a reset request, as on the Admin side (#149, D3421).
 */
@Resolver()
export class ShopPasswordResetGuardResolver {
  constructor(
    private readonly customers: CustomerService,
    @Inject(ACCOUNT_IDENTITY) private readonly identity: Pick<AccountIdentityPort, 'findByEmail'>,
    @Inject(ACCOUNT_THROTTLE) private readonly throttle: Pick<AccountThrottlePort, 'spendResetRequest'>,
  ) {}

  /** Starts a customer's password reset. Always answers success. */
  @Transaction()
  @Mutation()
  @Allow(Permission.Public)
  @RateLimit('reset-ip')
  async requestPasswordReset(
    @Ctx() ctx: RequestContext,
    @Args('emailAddress') emailAddress: string,
  ): Promise<SuccessResult> {
    const email = normalizeEmail(emailAddress);
    await this.throttle.spendResetRequest(operationOf(ctx), email);
    const administrator = await this.identity.findByEmail(operationOf(ctx), email);
    if (administrator === undefined) {
      await this.customers.requestPasswordReset(ctx, emailAddress);
    }
    return SUCCESS;
  }
}
