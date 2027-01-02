import { CatalogPlugin } from '@cod/plugin-catalog';
import { OffersPlugin } from '@cod/plugin-offers';
import { PlatformFlagsPlugin } from '@cod/plugin-platform-flags';
import { PlatformOutboxPlugin } from '@cod/plugin-platform-outbox';
import { PlatformPartitionsPlugin } from '@cod/plugin-platform-partitions';
import { RateLimitPlugin } from '@cod/plugin-rate-limit';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { AbandonedCheckoutController } from './api/abandoned-checkout.controller';
import { AbandonedCheckoutsResolver } from './api/abandoned.resolver';
import { CodOrdersResolver } from './api/cod-orders.resolver';
import { LiveSnapshotResolver } from './api/live.resolver';
import { OrderIntakeController } from './api/order-intake.controller';
import { orderIntakeAdminApiSchema } from './api/schema';
import { VisitorsController } from './api/visitors.controller';
import { CodOrderQueryService } from './application/cod-order-query.service';
import { FoundOrderPlacer } from './application/found-order.placer';
import { LinkedOrdersWriter } from './infrastructure/linked-orders.writer';
import { HoldReview } from './application/hold-review';
import { OrderGoodsWriter } from './application/order-goods.writer';
import { configureAbandonedPurge } from './infrastructure/abandoned-purge.task';
import { CodOrderAssignmentReader } from './infrastructure/cod-order-assignment.reader';
import { CodOrderAssignmentWriter } from './infrastructure/cod-order-assignment.writer';
import { CodOrderCarrierWriter } from './infrastructure/cod-order-carrier.writer';
import { CodOrderCashReader } from './infrastructure/cod-order-cash.reader';
import { CodOrderGoodsWriter } from './infrastructure/cod-order-goods.writer';
import { CodOrderLocks } from './infrastructure/cod-order-locks';
import { CodOrderAcceptanceWriter } from './infrastructure/cod-order-acceptance.writer';
import { CodOrderRefundsReader } from './infrastructure/cod-order-refunds.reader';
import { CodOrderPayoutWriter } from './infrastructure/cod-order-payout.writer';
import { CodOrderReturnsReader } from './infrastructure/cod-order-returns.reader';
import { CodOrderReturnsWriter } from './infrastructure/cod-order-returns.writer';
import { CodOrderTrackingWriter } from './infrastructure/cod-order-tracking.writer';
import { CodPayments } from './infrastructure/vendure/cod-payments';
import { CodOrderDispatchReader } from './infrastructure/cod-order-dispatch.reader';
import { CodOrderCopyReader } from './infrastructure/cod-order-copy.reader';
import { CodOrderCountsReader } from './infrastructure/cod-order-counts.reader';
import { CodOrderProjector } from './infrastructure/cod-order.projector';
import { CodOrderReader } from './infrastructure/cod-order.reader';
import { DashboardOrderPlacer } from './infrastructure/dashboard-order.placer';
import { configureIntakeHoldPurge } from './infrastructure/intake-hold-purge.task';
import { configureIntakeSpoolReplay } from './infrastructure/intake-spool-replay.task';
import { INTAKE_SPOOL_PROVIDERS } from './infrastructure/intake-spool.providers';
import { OrdersInDoubtRegistry } from './infrastructure/orders-in-doubt.registry';
import { SpamGateRegistry } from './infrastructure/spam-gate.registry';
import { ORDER_INTAKE_ENTITIES } from './infrastructure/order-intake-entities';
import { OrderSamples } from './infrastructure/order-samples.repository';
import { BuyerOrders } from './infrastructure/buyer-orders.reader';
import { ORDER_INTAKE_PROVIDERS } from './infrastructure/order-intake.providers';
import { ORDER_INTAKE_OPTIONS, type OrderIntakePluginOptions } from './infrastructure/plugin-options';
import { configureVisitorTasks } from './infrastructure/visitor-flush.task';
import { configureOrderMechanics } from './infrastructure/vendure/configure-order-mechanics';
import { OrderChannelConvergeService } from './infrastructure/vendure/order-channel-converge.service';
import { OrderChannelProvisioning } from './infrastructure/vendure/order-channel-provisioning';
import { OrderIntakeLifecycleHook } from './infrastructure/vendure/order-intake-lifecycle.hook';
import { OrderStockReader } from './infrastructure/order-stock.reader';
import { ProductAdIdsReader } from './infrastructure/product-ad-ids.reader';
import { SaleableStockCheck } from './infrastructure/vendure/saleable-stock';
import { StockRowLocks } from './infrastructure/vendure/stock-row-locks';
import { VariantStockRules } from './infrastructure/vendure/variant-stock-rules';
import { StoreChannelContexts } from './infrastructure/vendure/store-channel-contexts';

/**
 * Cash-on-delivery order intake (P3.S4): a buyer's signed store submit (`POST /store/orders`) becomes one pending
 * Vendure order, its `cod_order` read-model row and one `order.placed` event; a held intake leaves an `intake_hold`
 * row instead (D3411). Every submit is counted in the rate limiter's intake buckets and checked with Turnstile before
 * its token is verified (D3410, D3413), and a spam gate decides accept, hold or refuse (D3411): the evaluator the spam
 * plugin registers in the exported `SpamGateRegistry`, else the P3 screening gate (D4501). Tenancy scopes the
 * read-model tables (ADR 0002), signs the store route and calls the store-creation hook that provisions each channel's
 * COD order rows (D3407); the configuration step installs the ADR 0004/0009 order mechanics (D3406). The offers price
 * and verify the quote and read the buyer history from `cod_order` (D3416); the outbox carries `order.placed`. The Admin
 * API's `codOrders` lists `cod_order` for merchants under rbac's `orders.view` (D3419). A form left unsubmitted is kept
 * as an `abandoned_checkout` row (`POST /store/abandoned-checkouts`), converted by the intake, listed by
 * `abandonedCheckouts` and purged after 90 days (D3422). Storefront page views and beacons
 * (`POST /store/visitors/track`, `POST /store/live/beacon`) go to a Valkey buffer that feeds the merchant's
 * `liveSnapshot`; page views are flushed every 30 seconds into `visitor_event` and `visitor_session`, purged after 30
 * and 90 days (D3417, D3423, D3483). A submit Postgres cannot take is kept in a Valkey spool under the
 * `intake.spool.enabled` flag, answered 202 and replayed once `/readyz` is green (D3424). This module only wires the
 * layers.
 */
@VendurePlugin({
  imports: [
    PluginCommonModule,
    TenancyPlugin,
    RateLimitPlugin,
    CatalogPlugin,
    OffersPlugin,
    PlatformOutboxPlugin,
    PlatformPartitionsPlugin,
    PlatformFlagsPlugin,
  ],
  entities: ORDER_INTAKE_ENTITIES,
  providers: [
    { provide: ORDER_INTAKE_OPTIONS, useFactory: (): OrderIntakePluginOptions => OrderIntakePlugin.requireOptions() },
    StoreChannelContexts,
    OrderChannelProvisioning,
    OrderChannelConvergeService,
    OrderIntakeLifecycleHook,
    ...ORDER_INTAKE_PROVIDERS,
    ...INTAKE_SPOOL_PROVIDERS,
    CodOrderCountsReader,
  ],
  exports: [
    OrderChannelConvergeService,
    CodOrderProjector,
    CodOrderReader,
    SaleableStockCheck,
    OrderStockReader,
    StockRowLocks,
    VariantStockRules,
    DashboardOrderPlacer,
    FoundOrderPlacer,
    LinkedOrdersWriter,
    CodOrderCopyReader,
    CodOrderDispatchReader,
    SpamGateRegistry,
    OrdersInDoubtRegistry,
    HoldReview,
    CodOrderQueryService,
    CodOrderCountsReader,
    OrderSamples,
    OrderGoodsWriter,
    CodOrderAssignmentWriter,
    CodOrderAssignmentReader,
    CodOrderCarrierWriter,
    CodOrderTrackingWriter,
    CodPayments,
    CodOrderReturnsReader,
    CodOrderGoodsWriter,
    CodOrderLocks,
    CodOrderRefundsReader,
    CodOrderCashReader,
    CodOrderAcceptanceWriter,
    CodOrderPayoutWriter,
    CodOrderReturnsWriter,
    BuyerOrders,
    ProductAdIdsReader,
  ],
  controllers: [OrderIntakeController, AbandonedCheckoutController, VisitorsController],
  adminApiExtensions: {
    schema: orderIntakeAdminApiSchema,
    resolvers: [CodOrdersResolver, AbandonedCheckoutsResolver, LiveSnapshotResolver],
  },
  configuration: (config) =>
    configureIntakeSpoolReplay(
      configureIntakeHoldPurge(configureVisitorTasks(configureAbandonedPurge(configureOrderMechanics(config)))),
    ),
  compatibility: '^3.8.0',
})
// A Vendure plugin is a decorated class; `init` keeps its options where the providers read them.
// eslint-disable-next-line @typescript-eslint/no-extraneous-class
export class OrderIntakePlugin {
  static options: OrderIntakePluginOptions | undefined;

  /** Registers the plugin with its options. */
  static init(options: OrderIntakePluginOptions): typeof OrderIntakePlugin {
    OrderIntakePlugin.options = options;
    return OrderIntakePlugin;
  }

  /** The options `init` was given. @throws when the plugin was registered without `init`. */
  static requireOptions(): OrderIntakePluginOptions {
    if (OrderIntakePlugin.options === undefined) {
      throw new Error('OrderIntakePlugin is registered without options: use OrderIntakePlugin.init(...)');
    }
    return OrderIntakePlugin.options;
  }
}
