import type { InjectionToken, Provider } from '@nestjs/common';
import { AbandonedCheckoutService, type AbandonedCheckoutPorts } from '../application/abandoned-checkout.service';
import { CodOrderQueryService, type CodOrderQueryPorts } from '../application/cod-order-query.service';
import { IntakeService, type IntakeServicePorts } from '../application/intake.service';
import { IntakeSignalsService, type IntakeSignalsPorts } from '../application/intake-signals.service';
import { IntakeTransaction, type IntakeTransactionPorts } from '../application/intake-transaction';
import { VisitorFlushService, type VisitorFlushPorts } from '../application/visitor-flush.service';
import {
  VisitorSessionPurgeService,
  type VisitorSessionPurgePorts,
} from '../application/visitor-session-purge.service';
import { VisitorService, type VisitorPorts } from '../application/visitor.service';
import { AbandonedCheckoutRepository } from './abandoned-checkout.repository';
import { AbandonedStoreBucket } from './abandoned-store-bucket';
import { CodOrderHistoryRepository } from './cod-order-history.repository';
import { CodOrderListRepository } from './cod-order-list.repository';
import { TypeOrmCodOrderStore } from './cod-order.writer';
import { OffersBuyerHistoryAdapter } from './offers-buyer-history.adapter';
import { OffersIntakePricing } from './offers-pricing.adapter';
import { OffersOrderUsage } from './offer-usage.adapter';
import { TenancyOrderNumbers } from './order-number.adapter';
import { TenancyBusinessDirectory } from './tenancy-business-directory.adapter';
import { TenancyStoreChannels } from './tenancy-store-channels.adapter';
import { OutboxOrderPlaced } from './order-placed.outbox';
import { SPAM_GATE } from '../domain/spam-gate';
import { TypeOrmIntakeHoldStore } from './intake-hold.writer';
import { IntakeRateLimits } from './intake-rate-limits';
import { INTAKE_CHALLENGE, INTAKE_SCREENING_ADAPTERS } from './intake-screening.providers';
import { PgAbandonedCheckoutWriter } from './pg-abandoned-checkout.writer';
import { PgOrderCounter } from './pg-order-counter';
import { OtelQuoteMismatchMeter } from './quote-mismatch.metric';
import { TenantIntakeTransaction } from './tenant-intake-transaction.adapter';
import { ValkeyReplayGuard } from './valkey-replay-guard';
import { VendureOrderWriter } from './vendure-order-writer';
import { PgVisitorWriter } from './pg-visitor.writer';
import { ValkeyVisitorBuffer } from './valkey-visitor-buffer';
import { VisitorRateLimits } from './visitor-rate-limits';
import { VisitorSessionRepository } from './visitor-session.repository';
import { IoredisVisitorValkey, VISITOR_VALKEY } from './visitor-valkey';
import { VisitorsBootstrap } from './visitors-bootstrap';
import { SaleableStockCheck } from './vendure/saleable-stock';

/**
 * The adapters of the intake's ports (D3405, D3409, D3418), the buyer history the offers read (D3416) and the visitor
 * buffer (D3417).
 */
const ADAPTERS: Provider[] = [
  SaleableStockCheck,
  VendureOrderWriter,
  CodOrderHistoryRepository,
  CodOrderListRepository,
  TenancyStoreChannels,
  OffersBuyerHistoryAdapter,
  PgOrderCounter,
  TypeOrmCodOrderStore,
  TenantIntakeTransaction,
  OffersIntakePricing,
  OffersOrderUsage,
  TenancyOrderNumbers,
  OutboxOrderPlaced,
  OtelQuoteMismatchMeter,
  ValkeyReplayGuard,
  TypeOrmIntakeHoldStore,
  PgAbandonedCheckoutWriter,
  AbandonedCheckoutRepository,
  AbandonedStoreBucket,
  TenancyBusinessDirectory,
  IoredisVisitorValkey,
  { provide: VISITOR_VALKEY, useExisting: IoredisVisitorValkey },
  ValkeyVisitorBuffer,
  VisitorRateLimits,
  PgVisitorWriter,
  VisitorSessionRepository,
  VisitorsBootstrap,
  ...INTAKE_SCREENING_ADAPTERS,
];

/**
 * A use case built from a port bundle whose keys are paired with their providers by name, never by position (pattern
 * of the offers' providers): a key missing from `tokens` fails typecheck.
 */
function fromPorts<Ports extends object>(
  type: new (ports: Ports) => object,
  tokens: Readonly<Record<keyof Ports, InjectionToken>>,
): Provider {
  const keys = Object.keys(tokens) as (keyof Ports)[];
  return {
    provide: type,
    useFactory: (...values: unknown[]) =>
      new type(Object.fromEntries(keys.map((key, index) => [key, values[index]])) as Ports),
    inject: keys.map((key) => tokens[key]),
  };
}

const TRANSACTION_PORTS = {
  transactions: TenantIntakeTransaction,
  orders: TypeOrmCodOrderStore,
  holds: TypeOrmIntakeHoldStore,
  writer: VendureOrderWriter,
  numbers: TenancyOrderNumbers,
  usage: OffersOrderUsage,
  events: OutboxOrderPlaced,
  abandoned: PgAbandonedCheckoutWriter,
} as const satisfies Record<keyof IntakeTransactionPorts, InjectionToken>;

const SERVICE_PORTS = {
  pricing: OffersIntakePricing,
  orders: TypeOrmCodOrderStore,
  guards: IntakeSignalsService,
  gate: SPAM_GATE,
  replay: ValkeyReplayGuard,
  meter: OtelQuoteMismatchMeter,
  placement: IntakeTransaction,
} as const satisfies Record<keyof IntakeServicePorts, InjectionToken>;

const SIGNALS_PORTS = {
  buckets: IntakeRateLimits,
  challenge: INTAKE_CHALLENGE,
} as const satisfies Record<keyof IntakeSignalsPorts, InjectionToken>;

const QUERY_PORTS = {
  orders: CodOrderListRepository,
  stores: TenancyStoreChannels,
} as const satisfies Record<keyof CodOrderQueryPorts, InjectionToken>;

const ABANDONED_PORTS = {
  writer: PgAbandonedCheckoutWriter,
  storeBucket: AbandonedStoreBucket,
  rows: AbandonedCheckoutRepository,
  purge: AbandonedCheckoutRepository,
  businesses: TenancyBusinessDirectory,
  stores: TenancyStoreChannels,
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
} as const satisfies Record<keyof VisitorFlushPorts, InjectionToken>;

const VISITOR_SESSION_PURGE_PORTS = {
  sessions: VisitorSessionRepository,
  businesses: TenancyBusinessDirectory,
} as const satisfies Record<keyof VisitorSessionPurgePorts, InjectionToken>;

/** Every provider of the order intake besides the channel provisioning. */
export const ORDER_INTAKE_PROVIDERS: Provider[] = [
  ...ADAPTERS,
  fromPorts(IntakeSignalsService, SIGNALS_PORTS),
  fromPorts(IntakeTransaction, TRANSACTION_PORTS),
  fromPorts(IntakeService, SERVICE_PORTS),
  fromPorts(CodOrderQueryService, QUERY_PORTS),
  fromPorts(AbandonedCheckoutService, ABANDONED_PORTS),
  fromPorts(VisitorService, VISITOR_PORTS),
  fromPorts(VisitorFlushService, VISITOR_FLUSH_PORTS),
  fromPorts(VisitorSessionPurgeService, VISITOR_SESSION_PURGE_PORTS),
];
