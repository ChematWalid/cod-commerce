import type {
  DashboardOrderClient,
  ExchangeOrderBody,
  ExchangeQuoteBody,
  LineProblem,
  OrderStatus,
  TenantScope,
} from '@cod/shared';
import type { Failure } from '../errors';
import type { ReturnCaller } from './returned-orders.port';

/** The parcel that brought an order's goods to the buyer. */
export interface DeliveredParcel {
  readonly carrierAccountId: string;
  /** Its account still exists and its courier takes a parcel back for another. */
  readonly canExchange: boolean;
}

/**
 * Where the parcels of an earlier exchange are: `travelling` when one may still reach the buyer, `unconfirmed` when the
 * carrier never answered the create of one, so it may exist, `ended` otherwise.
 */
export type EarlierParcel = 'ended' | 'travelling' | 'unconfirmed';

/** The parcels an exchange depends on, at the carriers plugin. */
export interface ExchangeParcels {
  /** The delivered parcel of the business's order, or null. */
  deliveredOf(scope: TenantScope, codOrderId: string): Promise<DeliveredParcel | null>;
  /** Where the order's parcels are; one being handed over is `travelling` (R18). */
  whereaboutsOf(scope: TenantScope, codOrderId: string): Promise<EarlierParcel>;
}

/** What a merchant's order costs today, whole DZD; final only when every line and the delivery could be priced. */
export interface NewOrderTotals {
  readonly total: number;
  readonly shipping: number;
  readonly discounts: number;
  readonly lineProblems: readonly LineProblem[];
  readonly deliveryPriced: boolean;
}

/** The new order's form, filled in from the order it exchanges. */
export interface NewOrderPrefill {
  readonly client: DashboardOrderClient;
  readonly items: readonly {
    readonly variantId: string;
    readonly productId?: string | null;
    readonly quantity: number;
  }[];
  readonly deliveryAgentId: string | null;
  readonly original: { readonly total: number };
  readonly calculated: NewOrderTotals;
  readonly copiedFrom: string | null;
}

/** An order just placed, or placed earlier with the same key. */
export interface PlacedExchange {
  readonly id: string;
  readonly orderNumber: string;
  readonly status: OrderStatus;
}

/** What surrounds the placement of an exchange, in its transaction; each step runs once per idempotency key. */
export interface PlacementSteps {
  /** The request's idempotency key. */
  readonly key: string;
  /** Before anything is placed; answers the account the new parcel must go with. */
  readonly beforePlace: () => Promise<{ readonly carrierAccountId: string }>;
  readonly afterPlace: (placed: { readonly id: string; readonly total: number }) => Promise<void>;
}

/** Prices and places the new order as a copy of the one it exchanges, at order-ops. */
export interface OrderCopies {
  prefill(caller: ReturnCaller, orderId: string): Promise<NewOrderPrefill>;
  quote(caller: ReturnCaller, orderId: string, body: ExchangeQuoteBody): Promise<NewOrderTotals>;
  /** The whole `body` is what the key stands for: the same key with other goods is refused (R12). */
  place(caller: ReturnCaller, orderId: string, body: ExchangeOrderBody, steps: PlacementSteps): Promise<PlacedExchange>;
}

/** Writes the link of an exchange just placed, once: its credit never changes afterwards (D5315). */
export interface ExchangeLinks {
  link(
    scope: TenantScope,
    link: {
      readonly originalId: string;
      readonly exchangeId: string;
      readonly credit: number;
      readonly isCurrent: boolean;
    },
  ): Promise<void>;
  makeCurrent(
    scope: TenantScope,
    exchange: { readonly originalId: string; readonly exchangeId: string },
  ): Promise<void>;
}

/** How a request to place an exchange ended. */
export type ExchangeEnd = { readonly outcome: 'placed'; readonly exchangeOrderId: string } | Failure;

export interface ExchangeSignals<C> {
  /** Runs one request to place an exchange, traced. */
  exchanging<T>(work: () => Promise<T>): Promise<T>;
  /** Runs once per request, after its commit or rollback; a replay of a key places nothing and tells nothing. */
  exchangeEnded(ctx: C, originalId: string, end: ExchangeEnd): void;
}
