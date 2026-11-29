import { RateLimit } from '@cod/plugin-rate-limit';
import { Inject, type FactoryProvider } from '@nestjs/common';
import { Args, Context, Mutation, Resolver } from '@nestjs/graphql';
import {
  AdministratorService,
  Allow,
  ApiKeyService,
  AuthService,
  ConfigService,
  Ctx,
  CustomerService,
  HistoryService,
  Permission,
  type RequestContext,
  Transaction,
  UserService,
} from '@vendure/core';
// Core does not export its Shop resolvers; this one holds the stock behaviour every mutation below keeps.
import { ShopAuthResolver } from '@vendure/core/dist/api/resolvers/shop/shop-auth.resolver';

type Stock = ShopAuthResolver;
type HttpRequest = Parameters<Stock['resetPassword']>[2];
type HttpResponse = Parameters<Stock['resetPassword']>[3];

const STOCK_SHOP_AUTH = Symbol('STOCK_SHOP_AUTH');

/** Holds the stock resolver: a provider that were one itself would be registered as a resolver on every API. */
interface StockHolder {
  readonly resolver: Stock;
}

/**
 * The core Shop module's own instance is out of this plugin's reach, so the plugin keeps one of its own, built on the
 * same services.
 */
export const stockShopAuthProvider: FactoryProvider<StockHolder> = {
  provide: STOCK_SHOP_AUTH,
  useFactory: (...services: ConstructorParameters<typeof ShopAuthResolver>) => ({
    resolver: new ShopAuthResolver(...services),
  }),
  inject: [
    AuthService,
    UserService,
    AdministratorService,
    ConfigService,
    ApiKeyService,
    CustomerService,
    HistoryService,
  ],
};

/**
 * Shadows the Shop API mutations that spend an emailed token, send one or create an account, which the stock
 * resolver leaves without a limit (#149, D3421). Each keeps its stock `@Allow` and answer and only gains the policy
 * of its Admin counterpart, keyed by the signed client IP. Plugin resolvers are walked after the core ones, so these
 * win (as `SessionResolver` does for `logout`).
 */
@Resolver()
export class ShopTokenGuardResolver {
  private readonly stock: Stock;

  constructor(@Inject(STOCK_SHOP_AUTH) { resolver }: StockHolder) {
    this.stock = resolver;
  }

  /** Sets a customer's new password with an emailed token and signs them in. */
  @Transaction()
  @Mutation()
  @Allow(Permission.Public)
  @RateLimit('token-redeem-ip')
  resetPassword(
    @Ctx() ctx: RequestContext,
    @Args() args: Parameters<Stock['resetPassword']>[1],
    @Context('req') req: HttpRequest,
    @Context('res') res: HttpResponse,
  ): ReturnType<Stock['resetPassword']> {
    return this.stock.resetPassword(ctx, args, req, res);
  }

  /** Verifies a new customer's email with an emailed token and signs them in. */
  @Transaction()
  @Mutation()
  @Allow(Permission.Public)
  @RateLimit('token-redeem-ip')
  verifyCustomerAccount(
    @Ctx() ctx: RequestContext,
    @Args() args: Parameters<Stock['verifyCustomerAccount']>[1],
    @Context('req') req: HttpRequest,
    @Context('res') res: HttpResponse,
  ): ReturnType<Stock['verifyCustomerAccount']> {
    return this.stock.verifyCustomerAccount(ctx, args, req, res);
  }

  /** Moves a signed-in customer to the email an emailed token was sent to. */
  @Transaction()
  @Mutation()
  @Allow(Permission.Owner)
  @RateLimit('token-redeem-ip')
  updateCustomerEmailAddress(
    @Ctx() ctx: RequestContext,
    @Args() args: Parameters<Stock['updateCustomerEmailAddress']>[1],
  ): ReturnType<Stock['updateCustomerEmailAddress']> {
    return this.stock.updateCustomerEmailAddress(ctx, args);
  }

  /** Sends a new verification email. Always answers success. */
  @Transaction()
  @Mutation()
  @Allow(Permission.Public)
  @RateLimit('reset-ip')
  refreshCustomerVerification(
    @Ctx() ctx: RequestContext,
    @Args() args: Parameters<Stock['refreshCustomerVerification']>[1],
  ): ReturnType<Stock['refreshCustomerVerification']> {
    return this.stock.refreshCustomerVerification(ctx, args);
  }

  /** Creates a customer account. Answers success for a taken email too, as the stock one does. */
  @Transaction()
  @Mutation()
  @Allow(Permission.Public)
  @RateLimit('register-ip')
  registerCustomerAccount(
    @Ctx() ctx: RequestContext,
    @Args() args: Parameters<Stock['registerCustomerAccount']>[1],
  ): ReturnType<Stock['registerCustomerAccount']> {
    return this.stock.registerCustomerAccount(ctx, args);
  }
}
