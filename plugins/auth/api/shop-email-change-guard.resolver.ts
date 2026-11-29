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
 * Shadows the Shop API `requestUpdateCustomerEmailAddress` (D51), which any session can call and which answers whether
 * a password is right with no limit at all. Administrators are refused before any password is looked at; customers
 * keep the stock behaviour, under the Admin side's `current-password-ip` and `current-password-account` limits
 * (#149, D3421).
 */
@Resolver()
export class ShopEmailChangeGuardResolver {
  private readonly stock: StockShopAuthResolver;

  constructor(
    private readonly administrators: AdministratorService,
    @Inject(ACCOUNT_THROTTLE) private readonly throttle: Pick<AccountThrottlePort, 'spendForUser'>,
    @Inject(STOCK_SHOP_AUTH) { resolver }: StockShopAuthHolder,
  ) {
    this.stock = resolver;
  }

  /** Asks to move a customer's account to another email. */
  @Transaction()
  @Mutation()
  @Allow(Permission.Owner)
  @RateLimit('current-password-ip')
  async requestUpdateCustomerEmailAddress(
    @Ctx() ctx: RequestContext,
    @Args() args: Parameters<StockShopAuthResolver['requestUpdateCustomerEmailAddress']>[1],
  ): ReturnType<StockShopAuthResolver['requestUpdateCustomerEmailAddress']> {
    const { activeUserId } = ctx;
    if (activeUserId === undefined) {
      throw new ForbiddenError();
    }
    if ((await this.administrators.findOneByUserId(ctx, activeUserId)) !== undefined) {
      throw new UseAccountSecurityError();
    }
    await this.throttle.spendForUser('current-password-account', activeUserIdOf(ctx));
    return this.stock.requestUpdateCustomerEmailAddress(ctx, args);
  }
}
