import type { FactoryProvider } from '@nestjs/common';
import {
  AdministratorService,
  ApiKeyService,
  AuthService,
  ConfigService,
  CustomerService,
  HistoryService,
  UserService,
} from '@vendure/core';
// Core does not export its Shop resolvers; this one holds the stock behaviour the Shop guards delegate to.
import { ShopAuthResolver } from '@vendure/core/dist/api/resolvers/shop/shop-auth.resolver';

/** Core's own Shop auth resolver, whose answers the Shop guards keep (D3460). */
export type StockShopAuthResolver = ShopAuthResolver;

/** Injection token of the {@link StockShopAuthHolder}. */
export const STOCK_SHOP_AUTH = Symbol('STOCK_SHOP_AUTH');

/** Holds the stock resolver: a provider that were one itself would be registered as a resolver on every API. */
export interface StockShopAuthHolder {
  readonly resolver: StockShopAuthResolver;
}

/**
 * The core Shop module's own instance is out of this plugin's reach, so the plugin keeps one of its own, built on the
 * same services.
 */
export const stockShopAuthProvider: FactoryProvider<StockShopAuthHolder> = {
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
