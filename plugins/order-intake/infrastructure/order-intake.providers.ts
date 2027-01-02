import { SNOWFLAKE_ID_GENERATOR } from '@cod/plugin-tenancy';
import { type InjectionToken, Logger, type Provider } from '@nestjs/common';
import type { AbandonedCheckoutLogger } from '../domain/ports/abandoned-checkout-store.port';
import { AbandonedCheckoutService, type AbandonedCheckoutPorts } from '../application/abandoned-checkout.service';
import { CodOrderQueryService, type CodOrderQueryPorts } from '../application/cod-order-query.service';
import { HoldReview, type HoldReviewPorts } from '../application/hold-review';
import { IntakeHoldPurgeService, type IntakeHoldPurgePorts } from '../application/intake-hold-purge.service';
import { IntakeService, type IntakeServicePorts } from '../application/intake.service';
import { IntakeSignalsService, type IntakeSignalsPorts } from '../application/intake-signals.service';
import { FoundOrderPlacer, type FoundOrderPorts } from '../application/found-order.placer';
import { OrderGoodsWriter, type OrderGoodsPorts } from '../application/order-goods.writer';
import { IntakeTransaction, type IntakeTransactionPorts } from '../application/intake-transaction';
import { VisitorFlushService, type VisitorFlushPorts } from '../application/visitor-flush.service';
import {
  VisitorSessionPurgeService,
  type VisitorSessionPurgePorts,
} from '../application/visitor-session-purge.service';
import { VisitorService, type VisitorPorts } from '../application/visitor.service';
import { AbandonedCheckoutRepository } from './abandoned-checkout.repository';
import { fromPorts } from './from-ports';
import { AbandonedStoreBucket } from './abandoned-store-bucket';
import { CodOrderAssignmentReader } from './cod-order-assignment.reader';
import { CodOrderAssignmentWriter } from './cod-order-assignment.writer';
import { CodOrderCarrierWriter } from './cod-order-carrier.writer';
import { CodOrderReturnsReader } from './cod-order-returns.reader';
import { CodOrderCashReader } from './cod-order-cash.reader';
import { CodOrderGoodsWriter } from './cod-order-goods.writer';
import { CodOrderLocks } from './cod-order-locks';
import { CodOrderAcceptanceWriter } from './cod-order-acceptance.writer';
import { CodOrderRefundsReader } from './cod-order-refunds.reader';
import { CodOrderPayoutWriter } from './cod-order-payout.writer';
import { CodOrderReturnsWriter } from './cod-order-returns.writer';
import { CodOrderTrackingWriter } from './cod-order-tracking.writer';
import { CodOrderHistoryRepository } from './cod-order-history.repository';
import { CatalogOrderableProducts } from './catalog-orderable-products.adapter';
import { CodOrderListRepository } from './cod-order-list.repository';
import { OrdersInDoubtRegistry } from './orders-in-doubt.registry';
import { CodOrderProjector } from './cod-order.projector';
import { CodOrderDispatchReader } from './cod-order-dispatch.reader';
import { CodOrderCopyReader } from './cod-order-copy.reader';
import { CodOrderReader } from './cod-order.reader';
import { DashboardOrderPlacer } from './dashboard-order.placer';
import { CodOrderItemComponentRepository } from './cod-order-item-component.repository';
import { VendurePackedProducts } from './packed-products.reader';
import { TypeOrmCodOrderStore } from './cod-order.writer';
import { OffersBuyerHistoryAdapter } from './offers-buyer-history.adapter';
import { OffersPerformanceAdapter } from './offers-performance.adapter';
import { OffersIntakePricing } from './offers-pricing.adapter';
import { OffersOrderUsage } from './offer-usage.adapter';
import { TenancyOrderNumbers } from './order-number.adapter';
import { TenancyBusinessDirectory } from './tenancy-business-directory.adapter';
import { TenancyStoreCarrier } from './tenancy-store-carrier.adapter';
import { TenancyStoreChannels } from './tenancy-store-channels.adapter';
import { OutboxOrderPlaced } from './order-placed.outbox';
import { SPAM_GATE } from '../domain/spam-gate';
import { IntakeHoldPurgeRepository } from './intake-hold-purge.repository';
import { TypeOrmIntakeHoldStore } from './intake-hold.writer';
import { IntakeRateLimits } from './intake-rate-limits';
import { INTAKE_CHALLENGE, INTAKE_SCREENING_ADAPTERS } from './intake-screening.providers';
import { PgAbandonedCheckoutWriter } from './pg-abandoned-checkout.writer';
import { PgOrderCounter } from './pg-order-counter';
import { INTAKE_SUBMIT_METER } from '../domain/ports/intake-submit-meter.port';
import { OtelIntakeFlowMeter } from './intake-flow.signals';
import { PackOrderSignals } from './pack-order.signals';
import { withPhaseSignals } from './intake-phase.signals';
import { IntakeSubmitSignals } from './intake-submit.signals';
import { OrderDbConflictSignals } from './order-db-conflict.signals';
import { OtelQuoteMismatchMeter } from './quote-mismatch.metric';
import { TenantIntakeTransaction } from './tenant-intake-transaction.adapter';
import { ValkeyReplayGuard } from './valkey-replay-guard';
import { CodPayments } from './vendure/cod-payments';
import { VendureOrderWriter } from './vendure-order-writer';
import { OrderSamples } from './order-samples.repository';
import { ProductAdIdsReader } from './product-ad-ids.reader';
import { BuyerOrders } from './buyer-orders.reader';
import { PgVisitorWriter } from './pg-visitor.writer';
import { ValkeyPurgeCursor } from './valkey-purge-cursor';
import { ValkeyVisitorBuffer } from './valkey-visitor-buffer';
import { OtelVisitorDropMeter } from './visitor-drop.metric';
import { VisitorRateLimits } from './visitor-rate-limits';
import { VisitorSessionRepository } from './visitor-session.repository';
import { IoredisVisitorValkey, VISITOR_VALKEY } from './visitor-valkey';
import { VisitorsBootstrap } from './visitors-bootstrap';
import { TenancySpoolStoreContexts } from './spool-store-contexts';
import { OrderStockReader } from './order-stock.reader';
import { LinkedOrdersWriter } from './linked-orders.writer';
import { OriginalOrders } from './original-orders.adapter';
import { SentLinesWriter } from './vendure/sent-lines.writer';
import { SaleableStockCheck } from './vendure/saleable-stock';
import { StockRowLocks } from './vendure/stock-row-locks';
import { VariantNamesReader } from './vendure/variant-names.reader';
import { VariantStockRules } from './vendure/variant-stock-rules';

/**
 * The adapters of the intake's ports (D3405, D3409, D3418), the buyer history the offers read (D3416) and the visitor
 * buffer (D3417).
 */
const ADAPTERS: Provider[] = [
  VariantNamesReader,
  VariantStockRules,
  StockRowLocks,
  SaleableStockCheck,
  OrderStockReader,
  VendureOrderWriter,
  SentLinesWriter,
  OriginalOrders,
  LinkedOrdersWriter,
  CodOrderHistoryRepository,
  OrderSamples,
  BuyerOrders,
  ProductAdIdsReader,
  OrdersInDoubtRegistry,
  CodOrderListRepository,
  TenancyStoreCarrier,
  CatalogOrderableProducts,
  TenancyStoreChannels,
  OffersBuyerHistoryAdapter,
  OffersPerformanceAdapter,
  PgOrderCounter,
  TypeOrmCodOrderStore,
  CodOrderItemComponentRepository,
  VendurePackedProducts,
  CodOrderProjector,
  CodOrderReader,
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
  CodOrderCopyReader,
  CodOrderDispatchReader,
  DashboardOrderPlacer,
  OrderDbConflictSignals,
  TenantIntakeTransaction,
  OffersIntakePricing,
  OffersOrderUsage,
  TenancyOrderNumbers,
  OutboxOrderPlaced,
  OtelQuoteMismatchMeter,
  OtelIntakeFlowMeter,
  PackOrderSignals,
  IntakeSubmitSignals,
  { provide: INTAKE_SUBMIT_METER, useExisting: IntakeSubmitSignals },
  ValkeyReplayGuard,
  TypeOrmIntakeHoldStore,
  PgAbandonedCheckoutWriter,
  AbandonedCheckoutRepository,
  AbandonedStoreBucket,
  TenancyBusinessDirectory,
  IoredisVisitorValkey,
  { provide: VISITOR_VALKEY, useExisting: IoredisVisitorValkey },
  OtelVisitorDropMeter,
  ValkeyVisitorBuffer,
  ValkeyPurgeCursor,
  VisitorRateLimits,
  PgVisitorWriter,
  VisitorSessionRepository,
  IntakeHoldPurgeRepository,
  VisitorsBootstrap,
  ...INTAKE_SCREENING_ADAPTERS,
];

const ORDER_GOODS_PORTS = {
  products: VendurePackedProducts,
  components: CodOrderItemComponentRepository,
} as const satisfies Record<keyof OrderGoodsPorts, InjectionToken>;

const TRANSACTION_PORTS = {
  transactions: TenantIntakeTransaction,
  orders: TypeOrmCodOrderStore,
  holds: TypeOrmIntakeHoldStore,
  writer: VendureOrderWriter,
  goods: OrderGoodsWriter,
  ids: SNOWFLAKE_ID_GENERATOR,
  numbers: TenancyOrderNumbers,
  usage: OffersOrderUsage,
  events: OutboxOrderPlaced,
  abandoned: PgAbandonedCheckoutWriter,
  carriers: TenancyStoreCarrier,
  products: CatalogOrderableProducts,
  packOrders: PackOrderSignals,
} as const satisfies Record<keyof IntakeTransactionPorts, InjectionToken>;

const FOUND_ORDER_PORTS = {
  originals: OriginalOrders,
  lines: SentLinesWriter,
  writer: VendureOrderWriter,
  goods: OrderGoodsWriter,
  orders: TypeOrmCodOrderStore,
  numbers: TenancyOrderNumbers,
  ids: SNOWFLAKE_ID_GENERATOR,
} as const satisfies Record<keyof FoundOrderPorts, InjectionToken>;

const SERVICE_PORTS = {
  pricing: OffersIntakePricing,
  orders: TypeOrmCodOrderStore,
  guards: IntakeSignalsService,
  gate: SPAM_GATE,
  replay: ValkeyReplayGuard,
  meter: OtelQuoteMismatchMeter,
  placement: IntakeTransaction,
  inflight: ValkeyReplayGuard,
} as const satisfies Record<keyof IntakeServicePorts, InjectionToken>;

const HOLD_REVIEW_PORTS = {
  holds: TypeOrmIntakeHoldStore,
  stores: TenancySpoolStoreContexts,
  pricing: OffersIntakePricing,
  orders: TypeOrmCodOrderStore,
  placement: IntakeTransaction,
  transactions: TenantIntakeTransaction,
  abandoned: PgAbandonedCheckoutWriter,
  replay: ValkeyReplayGuard,
} as const satisfies Record<keyof HoldReviewPorts, InjectionToken>;

const SIGNALS_PORTS = {
  buckets: IntakeRateLimits,
  challenge: INTAKE_CHALLENGE,
} as const satisfies Record<keyof IntakeSignalsPorts, InjectionToken>;

const QUERY_PORTS = {
  orders: CodOrderListRepository,
  stores: TenancyStoreChannels,
} as const satisfies Record<keyof CodOrderQueryPorts, InjectionToken>;

/** Injection token of the abandoned checkouts' {@link AbandonedCheckoutLogger}. */
const ABANDONED_LOGGER: unique symbol = Symbol('AbandonedCheckoutLogger');

const abandonedLogger = (): AbandonedCheckoutLogger => ({
  warn: (message) => {
    Logger.warn(JSON.stringify({ event: 'order_intake.abandoned.dropped', message }), 'OrderIntakeAbandoned');
  },
});

const ABANDONED_PORTS = {
  writer: PgAbandonedCheckoutWriter,
  pricing: OffersIntakePricing,
  storeBucket: AbandonedStoreBucket,
  rows: AbandonedCheckoutRepository,
  purge: AbandonedCheckoutRepository,
  businesses: TenancyBusinessDirectory,
  cursor: ValkeyPurgeCursor,
  stores: TenancyStoreChannels,
  logger: ABANDONED_LOGGER,
  flow: OtelIntakeFlowMeter,
} as const satisfies Record<keyof AbandonedCheckoutPorts, InjectionToken>;

const VISITOR_PORTS = {
  buckets: VisitorRateLimits,
  buffer: ValkeyVisitorBuffer,
  live: ValkeyVisitorBuffer,
  stores: TenancyStoreChannels,
} as const satisfies Record<keyof VisitorPorts, InjectionToken>;

const VISITOR_FLUSH_PORTS = {
  drain: ValkeyVisitorBuffer,
  rows: PgVisitorWriter,
  drops: OtelVisitorDropMeter,
  flow: OtelIntakeFlowMeter,
} as const satisfies Record<keyof VisitorFlushPorts, InjectionToken>;

const VISITOR_SESSION_PURGE_PORTS = {
  sessions: VisitorSessionRepository,
  businesses: TenancyBusinessDirectory,
  cursor: ValkeyPurgeCursor,
} as const satisfies Record<keyof VisitorSessionPurgePorts, InjectionToken>;

const INTAKE_HOLD_PURGE_PORTS = {
  holds: IntakeHoldPurgeRepository,
  businesses: TenancyBusinessDirectory,
  cursor: ValkeyPurgeCursor,
} as const satisfies Record<keyof IntakeHoldPurgePorts, InjectionToken>;

/** Every provider of the order intake besides the channel provisioning. */
export const ORDER_INTAKE_PROVIDERS: Provider[] = [
  ...ADAPTERS,
  fromPorts(IntakeSignalsService, SIGNALS_PORTS),
  fromPorts(OrderGoodsWriter, ORDER_GOODS_PORTS),
  fromPorts(IntakeTransaction, TRANSACTION_PORTS),
  fromPorts(FoundOrderPlacer, FOUND_ORDER_PORTS),
  fromPorts(IntakeService, SERVICE_PORTS, withPhaseSignals),
  fromPorts(HoldReview, HOLD_REVIEW_PORTS),
  fromPorts(CodOrderQueryService, QUERY_PORTS),
  { provide: ABANDONED_LOGGER, useFactory: abandonedLogger },
  fromPorts(AbandonedCheckoutService, ABANDONED_PORTS),
  fromPorts(VisitorService, VISITOR_PORTS),
  fromPorts(VisitorFlushService, VISITOR_FLUSH_PORTS),
  fromPorts(VisitorSessionPurgeService, VISITOR_SESSION_PURGE_PORTS),
  fromPorts(IntakeHoldPurgeService, INTAKE_HOLD_PURGE_PORTS),
];
