import { RateLimit } from '@cod/plugin-rate-limit';
import { Inject } from '@nestjs/common';
import { Args, Mutation, Resolver } from '@nestjs/graphql';
import {
  AdministratorService,
  Allow,
  Ctx,
  ForbiddenError,
  Permission,
  type RequestContext,
  Transaction,
} from '@vendure/core';
import { ACCOUNT_THROTTLE } from '../application/tokens';
import type { AccountThrottlePort } from '../domain/ports/account-credentials.port';
import { activeUserIdOf } from './operation';
import { STOCK_SHOP_AUTH, type StockShopAuthHolder, type StockShopAuthResolver } from './stock-shop-auth';
import { UseAccountSecurityError } from './use-account-security.error';

/**
 * Shadows the Shop API `updateCustomerPassword` (D21), which any session can call. For an administrator it would skip
 * the rate limit, the voiding of open tokens and the ending of other sessions, so administrators are refused.
 * Customers keep the stock behaviour, under the Admin side's `current-password-ip` and `current-password-account`
 * limits (#149, D3421).
 */
@Resolver()
export class ShopAccountGuardResolver {
  private readonly stock: StockShopAuthResolver;

  constructor(
    private readonly administrators: AdministratorService,
    @Inject(ACCOUNT_THROTTLE) private readonly throttle: Pick<AccountThrottlePort, 'spendForUser'>,
    @Inject(STOCK_SHOP_AUTH) { resolver }: StockShopAuthHolder,
  ) {
    this.stock = resolver;
  }

  /** Changes a customer's password. */
  @Transaction()
  @Mutation()
  @Allow(Permission.Owner)
  @RateLimit('current-password-ip')
  async updateCustomerPassword(
    @Ctx() ctx: RequestContext,
    @Args() args: Parameters<StockShopAuthResolver['updateCustomerPassword']>[1],
  ): ReturnType<StockShopAuthResolver['updateCustomerPassword']> {
    const { activeUserId } = ctx;
    if (activeUserId === undefined) {
      throw new ForbiddenError();
    }
    if ((await this.administrators.findOneByUserId(ctx, activeUserId)) !== undefined) {
      throw new UseAccountSecurityError();
    }
    await this.throttle.spendForUser('current-password-account', activeUserIdOf(ctx));
    return this.stock.updateCustomerPassword(ctx, args);
  }
}
