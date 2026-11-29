import { RateLimit } from '@cod/plugin-rate-limit';
import { Inject } from '@nestjs/common';
import { Args, Context, Mutation, Resolver } from '@nestjs/graphql';
import { Allow, ConfigService, Ctx, Permission, type RequestContext, Transaction, UserService } from '@vendure/core';
import { ACCOUNT_THROTTLE } from '../application/tokens';
import type { AccountThrottlePort } from '../domain/ports/account-credentials.port';
import { operationOf } from './operation';
import { STOCK_SHOP_AUTH, type StockShopAuthHolder, type StockShopAuthResolver } from './stock-shop-auth';

type HttpRequest = Parameters<StockShopAuthResolver['resetPassword']>[2];
type HttpResponse = Parameters<StockShopAuthResolver['resetPassword']>[3];
type Throttle = Pick<AccountThrottlePort, 'spendForEmail' | 'clearLoginLockout'>;

/**
 * Shadows the Shop API mutations that spend an emailed token, send one or create an account, which the stock
 * resolver leaves without a limit (#149, D3421). Each keeps its stock `@Allow` and answer and only gains the limits
 * of its Admin counterpart, keyed by the signed client IP. Plugin resolvers are walked after the core ones, so these
 * win (as `SessionResolver` does for `logout`).
 */
@Resolver()
export class ShopTokenGuardResolver {
  private readonly stock: StockShopAuthResolver;

  constructor(
    @Inject(STOCK_SHOP_AUTH) { resolver }: StockShopAuthHolder,
    @Inject(ACCOUNT_THROTTLE) private readonly throttle: Throttle,
    private readonly users: UserService,
    private readonly config: ConfigService,
  ) {
    this.stock = resolver;
  }

  /**
   * Sets a customer's new password with an emailed token and signs them in. The sign-in goes through the throttled
   * login, so the login lockout of the token's owner from this address is cleared first, as the Admin reset does
   * (D605); otherwise a locked-out customer's reset would be refused and rolled back. Only a live token clears it:
   * core keeps an expired one stored, which would otherwise reset the doubling lockout at will (D3460).
   */
  @Transaction()
  @Mutation()
  @Allow(Permission.Public)
  @RateLimit('token-redeem-ip')
  async resetPassword(
    @Ctx() ctx: RequestContext,
    @Args() args: Parameters<StockShopAuthResolver['resetPassword']>[1],
    @Context('req') req: HttpRequest,
    @Context('res') res: HttpResponse,
  ): ReturnType<StockShopAuthResolver['resetPassword']> {
    await this.clearLockoutForLiveToken(ctx, args.token);
    return this.stock.resetPassword(ctx, args, req, res);
  }

  /** Verifies a new customer's email with an emailed token and signs them in. */
  @Transaction()
  @Mutation()
  @Allow(Permission.Public)
  @RateLimit('token-redeem-ip')
  verifyCustomerAccount(
    @Ctx() ctx: RequestContext,
    @Args() args: Parameters<StockShopAuthResolver['verifyCustomerAccount']>[1],
    @Context('req') req: HttpRequest,
    @Context('res') res: HttpResponse,
  ): ReturnType<StockShopAuthResolver['verifyCustomerAccount']> {
    return this.stock.verifyCustomerAccount(ctx, args, req, res);
  }

  /** Moves a signed-in customer to the email an emailed token was sent to. */
  @Transaction()
  @Mutation()
  @Allow(Permission.Owner)
  @RateLimit('token-redeem-ip')
  updateCustomerEmailAddress(
    @Ctx() ctx: RequestContext,
    @Args() args: Parameters<StockShopAuthResolver['updateCustomerEmailAddress']>[1],
  ): ReturnType<StockShopAuthResolver['updateCustomerEmailAddress']> {
    return this.stock.updateCustomerEmailAddress(ctx, args);
  }

  /** Sends a new verification email. Always answers success; the email's `reset-account` bucket also limits it. */
  @Transaction()
  @Mutation()
  @Allow(Permission.Public)
  @RateLimit('reset-ip')
  async refreshCustomerVerification(
    @Ctx() ctx: RequestContext,
    @Args() args: Parameters<StockShopAuthResolver['refreshCustomerVerification']>[1],
  ): ReturnType<StockShopAuthResolver['refreshCustomerVerification']> {
    await this.throttle.spendForEmail('reset-account', args.emailAddress);
    return this.stock.refreshCustomerVerification(ctx, args);
  }

  /** Creates a customer account. Answers success for a taken email too, as the stock one does. */
  @Transaction()
  @Mutation()
  @Allow(Permission.Public)
  @RateLimit('register-ip')
  registerCustomerAccount(
    @Ctx() ctx: RequestContext,
    @Args() args: Parameters<StockShopAuthResolver['registerCustomerAccount']>[1],
  ): ReturnType<StockShopAuthResolver['registerCustomerAccount']> {
    return this.stock.registerCustomerAccount(ctx, args);
  }

  private async clearLockoutForLiveToken(ctx: RequestContext, token: string): Promise<void> {
    const owner = await this.users.getUserByPasswordResetToken(ctx, token);
    if (owner === undefined) {
      return;
    }
    if (await this.config.authOptions.verificationTokenStrategy.verifyVerificationToken(ctx, token)) {
      await this.throttle.clearLoginLockout(operationOf(ctx), owner.identifier);
    }
  }
}
