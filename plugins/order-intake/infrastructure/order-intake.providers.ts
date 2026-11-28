import type { InjectionToken, Provider } from '@nestjs/common';
import { IntakeService, type IntakeServicePorts } from '../application/intake.service';
import { IntakeTransaction, type IntakeTransactionPorts } from '../application/intake-transaction';
import { CodOrderHistoryRepository } from './cod-order-history.repository';
import { TypeOrmCodOrderStore } from './cod-order.writer';
import { OffersBuyerHistoryAdapter } from './offers-buyer-history.adapter';
import { OffersIntakePricing } from './offers-pricing.adapter';
import { OffersOrderUsage } from './offer-usage.adapter';
import { TenancyOrderNumbers } from './order-number.adapter';
import { OutboxOrderPlaced } from './order-placed.outbox';
import { PgOrderCounter } from './pg-order-counter';
import { ORDER_INTAKE_OPTIONS, type OrderIntakePluginOptions } from './plugin-options';
import { OtelQuoteMismatchMeter } from './quote-mismatch.metric';
import { TenantIntakeTransaction } from './tenant-intake-transaction.adapter';
import { ValkeyReplayGuard } from './valkey-replay-guard';
import { VendureOrderWriter } from './vendure-order-writer';
import { INTAKE_GUARDS, intakeGuardsFor } from './staged-intake-guards';
import { SaleableStockCheck } from './vendure/saleable-stock';

/** The adapters of the intake's ports (D3405, D3409, D3418) and the buyer history the offers read (D3416). */
const ADAPTERS: Provider[] = [
  SaleableStockCheck,
  VendureOrderWriter,
  CodOrderHistoryRepository,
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
  {
    provide: INTAKE_GUARDS,
    useFactory: (options: OrderIntakePluginOptions) => intakeGuardsFor(options),
    inject: [ORDER_INTAKE_OPTIONS],
  },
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
  writer: VendureOrderWriter,
  numbers: TenancyOrderNumbers,
  usage: OffersOrderUsage,
  events: OutboxOrderPlaced,
} as const satisfies Record<keyof IntakeTransactionPorts, InjectionToken>;

const SERVICE_PORTS = {
  pricing: OffersIntakePricing,
  orders: TypeOrmCodOrderStore,
  guards: INTAKE_GUARDS,
  replay: ValkeyReplayGuard,
  meter: OtelQuoteMismatchMeter,
  placement: IntakeTransaction,
} as const satisfies Record<keyof IntakeServicePorts, InjectionToken>;

/** Every provider of the order intake besides the channel provisioning. */
export const ORDER_INTAKE_PROVIDERS: Provider[] = [
  ...ADAPTERS,
  fromPorts(IntakeTransaction, TRANSACTION_PORTS),
  fromPorts(IntakeService, SERVICE_PORTS),
];
