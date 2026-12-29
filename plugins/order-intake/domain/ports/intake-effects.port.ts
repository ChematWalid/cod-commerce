import type { OrderChannel, OrderPlacedPayload } from '@cod/shared';
import type { IntakeScope } from '../intake';
import type { AppliedOfferRecord } from '../rows';
import type { OperationContext } from './operation-context.port';

/** The business's gapless order numbers (ADR 0009 §6): taken in the intake transaction, so a rollback leaves no gap. */
export interface OrderNumberPort {
  next(ctx: OperationContext, businessId: string): Promise<string>;
}

/** The uses an order records on its offers and codes: the token's applied offers and the buyer's earlier orders. */
export interface OrderUses {
  readonly applied: readonly AppliedOfferRecord[];
  readonly buyerOrdersBefore: number;
}

/** The offers' total-use counters (D2510): `false` when an offer or code reached its total limit (a lost race). */
export interface OfferUsagePort {
  recordOrderUses(ctx: OperationContext, scope: IntakeScope, uses: OrderUses): Promise<boolean>;
}

export interface PackOrdersPort {
  placed(ctx: OperationContext, channel: OrderChannel): Promise<void>;
}

/** The `order.placed` outbox event, written in the intake transaction (ADR 0016). */
export interface OrderPlacedEvent {
  readonly codOrderId: string;
  readonly payload: OrderPlacedPayload;
}

/** Writes the `order.placed` event with the quote hash as its dedupe key (D3405). */
export interface OrderPlacedPublisher {
  add(ctx: OperationContext, scope: IntakeScope, event: OrderPlacedEvent): Promise<void>;
}

/**
 * The replay cache in front of the claim tables (D3409): written after commit only, never the truth. An outage reads
 * as a miss and a failed write is logged, never thrown.
 */
export interface ReplayGuardPort {
  /** The claim reference cached for the hash (`order:<id>` or `hold:<id>`), or null on a miss or an outage. */
  peek(quoteHash: string): Promise<string | null>;
  /** Caches the claim reference of a committed intake, if none is cached yet. */
  remember(quoteHash: string, ref: string): Promise<void>;
}

/** Rewrites a cached claim once it changed: a released hold's `hold:<id>` becomes its order's `order:<id>` (D4507). */
export interface ReplayRewritePort {
  /** Caches `ref` for the hash whatever was cached; a failed write is logged, never thrown. */
  rewrite(quoteHash: string, ref: string): Promise<void>;
}

/**
 * The in-flight marker of #334 (D4508): the copies of one submit (same quote hash, same device) in flight for a few
 * seconds, so a copy the screening would hold can answer its clean twin's order instead. It fails open: a Valkey fault
 * is logged and reads as no twin, and the copy is held as before.
 */
export interface InFlightMarkerPort {
  /** Counts this copy in flight. */
  enter(quoteHash: string, deviceId: string): Promise<void>;
  /** Counts this copy out once its answer is known, so a retry never waits on a copy that is gone. */
  leave(quoteHash: string, deviceId: string): Promise<void>;
  /** Whether another copy of the submit is in flight. */
  twinInFlight(quoteHash: string, deviceId: string): Promise<boolean>;
}

/** Counts an honoured token whose recompute differs from its total (D3418). */
export interface MismatchMeter {
  increment(): void;
}
