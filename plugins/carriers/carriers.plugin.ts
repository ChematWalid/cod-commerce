import { CatalogPlugin } from '@cod/plugin-catalog';
import { DeliveryPricingPlugin } from '@cod/plugin-delivery-pricing';
import { GeoPlugin } from '@cod/plugin-geo';
import { OrderIntakePlugin, OrdersInDoubtRegistry } from '@cod/plugin-order-intake';
import {
  LIVE_PARCEL_REGISTRAR,
  type LiveParcelRegistrar,
  type LiveParcels,
  OrderOpsPlugin,
} from '@cod/plugin-order-ops';
import { PlatformFlagsPlugin } from '@cod/plugin-platform-flags';
import { PlatformJobsPlugin } from '@cod/plugin-platform-jobs';
import { PlatformOutboxPlugin } from '@cod/plugin-platform-outbox';
import { PlatformSecretsPlugin, TenantSecretProviderRegistry } from '@cod/plugin-platform-secrets';
import { RateLimitPlugin } from '@cod/plugin-rate-limit';
import { TeamPlugin } from '@cod/plugin-team';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import {
  Inject,
  type MiddlewareConsumer,
  type NestModule,
  type OnApplicationBootstrap,
  type OnModuleInit,
} from '@nestjs/common';
import { PluginCommonModule, type RequestContext, VendurePlugin } from '@vendure/core';
import { CarrierAccountsController } from './api/accounts.controller';
import { CredentialThrottle } from './api/credential-throttle';
import { CarriersTranslations } from './api/carriers-translations';
import { DispatchController } from './api/dispatch.controller';
import { OrderCarrierController } from './api/order-carrier.controller';
import { ParcelDoubtController } from './api/parcel-doubt.controller';
import { RestI18nMiddleware } from './api/rest-i18n.middleware';
import { CARRIER_ADAPTER_REGISTRAR, CarrierAdapterRegistry } from './application/adapter-registry';
import { CarrierCalls } from './application/carrier-calls';
import { DoubtSettlement } from './application/doubt-settlement';
import { ParcelActionHandlers } from './application/parcel-action-handlers';
import { ParcelActions } from './application/parcel-actions.service';
import { SettleDoubtService } from './application/settle-doubt.service';
import { ParcelTakeoverService } from './application/parcel-takeover.service';
import { DISPATCH_ORIGINS_REGISTRAR } from './application/dispatch-origins.registry';
import { RETURNED_GOODS_REGISTRAR } from './application/returned-goods-registry';
import { STOCK_AVAILABILITY } from './domain/ports/stock-availability.port';
import { CARRIER_SECRET_PROVIDER, CARRIER_SECRET_REF_PATTERN } from './domain/secret-ref';
import { CarrierAdapterKit } from './infrastructure/adapter-kit/carrier-adapter-kit';
import { ArchivedStoreHook } from './infrastructure/archived-store.hook';
import { StoreCarrierProducts } from './infrastructure/adapter-kit/store-carrier-products';
import { CARRIER_ACCOUNT_PROVIDERS } from './infrastructure/carrier-accounts.providers';
import { CarrierAccounts } from './infrastructure/carrier-accounts';
import { CarrierShipments } from './infrastructure/carrier-shipments';
import { CARRIER_CALLS_PROVIDER } from './infrastructure/carrier-calls.providers';
import { CARRIER_PRICE_SYNC_PROVIDER } from './infrastructure/carrier-price-sync.adapter';
import { CARRIERS_ENTITIES } from './infrastructure/carriers-entities';
import { DispatchBatchRepository } from './infrastructure/dispatch-batch.repository';
import { DISPATCH_REQUEST_PROVIDERS } from './infrastructure/dispatch-request.providers';
import { DISPATCH_WORKER_PROVIDERS } from './infrastructure/dispatch-worker.providers';
import { ORDER_CARRIER_PROVIDERS } from './infrastructure/order-carrier.providers';
import { configureParcelActionPurge } from './infrastructure/parcel-action-purge.task';
import { PARCEL_ACTION_PROVIDERS } from './infrastructure/parcel-action.providers';
import { PARCEL_DOUBT_PROVIDERS } from './infrastructure/parcel-doubt.providers';
import { ordersInDoubtSql } from './infrastructure/parcel-in-doubt.sql';
import { ParcelRepository } from './infrastructure/parcel.repository';
import { configureParcelTakeover } from './infrastructure/parcel-takeover.task';
import { PRICE_SYNC_PROVIDER } from './infrastructure/price-sync.providers';
import { configurePriceSync } from './infrastructure/price-sync.task';
import { PRIVATE_COURIER } from './infrastructure/private-courier/private-courier.adapter';
import { StoreCarrierCheck } from './infrastructure/store-carrier.check';
import { CarrierWorkerScopes } from './infrastructure/worker-scopes';
import { carrierSignals } from './infrastructure/carriers.signals';
import { startPriceSyncSeries } from './infrastructure/price-sync.signals';

/** Every REST controller of carriers. */
export const CARRIERS_REST_CONTROLLERS = [
  CarrierAccountsController,
  OrderCarrierController,
  DispatchController,
  ParcelDoubtController,
];

/**
 * Carriers (P5.S1): the delivery companies a business connected and the parcels it handed them (D5100). Tenancy asks it
 * whether a store may default to an account, and delivery-pricing for a carrier's prices (D5116); it sets an order's
 * carrier within order-ops' reach on intake's `cod_order` (D5119), and dispatches orders through it: a request opens
 * parcels, one job each on the `dispatch` queue calls the carrier and ships (D5109 to D5113). Carrier plugins import it and register their adapters
 * in `onModuleInit` (D5101). This module only wires the layers.
 */
@VendurePlugin({
  imports: [
    PluginCommonModule,
    TenancyPlugin,
    PlatformFlagsPlugin,
    PlatformJobsPlugin,
    PlatformOutboxPlugin,
    PlatformSecretsPlugin,
    TeamPlugin,
    RateLimitPlugin,
    CatalogPlugin,
    GeoPlugin,
    DeliveryPricingPlugin,
    OrderIntakePlugin,
    OrderOpsPlugin,
  ],
  entities: CARRIERS_ENTITIES,
  providers: [
    ...CARRIER_ACCOUNT_PROVIDERS,
    ...ORDER_CARRIER_PROVIDERS,
    ...DISPATCH_REQUEST_PROVIDERS,
    ...DISPATCH_WORKER_PROVIDERS,
    ...PARCEL_DOUBT_PROVIDERS,
    ...PARCEL_ACTION_PROVIDERS,
    CARRIER_CALLS_PROVIDER,
    CARRIER_PRICE_SYNC_PROVIDER,
    PRICE_SYNC_PROVIDER,
    StoreCarrierProducts,
    CarrierAdapterKit,
    StoreCarrierCheck,
    ArchivedStoreHook,
    DispatchBatchRepository,
    ParcelRepository,
    CarriersTranslations,
    CredentialThrottle,
  ],
  controllers: CARRIERS_REST_CONTROLLERS,
  exports: [
    CARRIER_ADAPTER_REGISTRAR,
    RETURNED_GOODS_REGISTRAR,
    DISPATCH_ORIGINS_REGISTRAR,
    CarrierAdapterKit,
    STOCK_AVAILABILITY,
    CarrierAccounts,
    CarrierShipments,
    CarrierCalls,
    CarrierWorkerScopes,
    ParcelRepository,
    ParcelActions,
    ParcelActionHandlers,
    ParcelTakeoverService,
    DoubtSettlement,
  ],
  configuration: (config) => configureParcelTakeover(configurePriceSync(configureParcelActionPurge(config))),
  dashboard: './dashboard/index.tsx',
  compatibility: '^3.8.0',
})
export class CarriersPlugin implements NestModule, OnModuleInit, OnApplicationBootstrap {
  // eslint-disable-next-line max-params -- Nest injection: one argument per collaborator
  constructor(
    @Inject(TenantSecretProviderRegistry) private readonly secretProviders: TenantSecretProviderRegistry,
    @Inject(CarrierAdapterRegistry) private readonly adapters: CarrierAdapterRegistry,
    @Inject(LIVE_PARCEL_REGISTRAR) private readonly liveParcels: LiveParcelRegistrar,
    @Inject(ParcelRepository) private readonly parcels: ParcelRepository,
    @Inject(SettleDoubtService) private readonly doubts: SettleDoubtService<RequestContext>,
    @Inject(OrdersInDoubtRegistry) private readonly ordersInDoubt: OrdersInDoubtRegistry,
  ) {}

  /**
   * Carrier credentials are `internal`: only the account routes reach them, behind their own permissions (M7). The
   * private courier is the one adapter that needs no plugin of its own.
   */
  onModuleInit(): void {
    this.secretProviders.register({
      provider: CARRIER_SECRET_PROVIDER,
      refPattern: CARRIER_SECRET_REF_PATTERN,
      internal: true,
    });
    this.adapters.register(PRIVATE_COURIER);
    this.ordersInDoubt.register(ordersInDoubtSql);
    const { parcels, doubts } = this;
    const lookup: LiveParcels = {
      hasLive: (scope, codOrderId) => parcels.hasLive(scope, codOrderId),
      hasInDoubt: (scope, codOrderId) => parcels.hasInDoubt(scope, codOrderId),
      hasUnsettled: (scope, codOrderId) => doubts.awaitsAnswer(scope, codOrderId),
      mayHaveLeftWith: (scope, codOrderId, fulfilmentId) => parcels.mayHaveLeftWith(scope, codOrderId, fulfilmentId),
    };
    this.liveParcels.register(lookup, {
      lock: (scope, parcelIds) => doubts.lock(scope, parcelIds),
      settle: (scope, codOrderId, parcelIds) => doubts.settleWithCancel(scope, codOrderId, parcelIds),
    });
  }

  onApplicationBootstrap(): void {
    carrierSignals.start(this.adapters.systems());
    startPriceSyncSeries();
  }

  /** REST refusals are translated, like GraphQL ones. */
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RestI18nMiddleware).forRoutes(...CARRIERS_REST_CONTROLLERS);
  }
}
