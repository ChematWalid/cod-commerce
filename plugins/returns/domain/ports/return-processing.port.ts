import type { ArrivedFirst, ReturnKind, ReturnLine, TenantScope } from '@cod/shared';
import type { Failure } from '../errors';
import type { ReturnTotals } from '../split';
import type { ReturnCaller, ReturnedOrder } from './returned-orders.port';
import type { ReturnRecord } from './returns-store.port';

/** The team's notes on a return: a comment of its order, kept nowhere else (D5304). */
export interface ReturnNotes {
  add(caller: ReturnCaller, codOrderId: string, body: string, at: Date): Promise<void>;
  addRequiredReason(caller: ReturnCaller, codOrderId: string, reason: string, at: Date): Promise<void>;
}

/** The parcels orders were handed to carriers in. */
export interface CarrierParcels {
  /** The parcel of order `codOrderId` that a carrier took, or null. */
  takenOf(scope: TenantScope, codOrderId: string): Promise<string | null>;
}

/** What `return.processed` tells: the return, its order and where each variant's units went. */
export interface ProcessedReturn {
  readonly record: ReturnRecord;
  readonly order: ReturnedOrder;
  readonly lines: readonly ReturnLine[];
  readonly at: Date;
}

export interface ReversedReturn {
  readonly record: ReturnRecord;
  readonly endId: string | null;
  readonly at: Date;
}

/** Where a processed return is published, in the caller's transaction. */
export interface ReturnEvents {
  processed(scope: TenantScope, processed: ProcessedReturn): Promise<void>;
  reversed(scope: TenantScope, reversed: ReversedReturn): Promise<void>;
  standingChanged(scope: TenantScope, record: ReturnRecord): Promise<void>;
}

/** Whether a member processed one return by hand, or several at once. */
export type ProcessMode = 'single' | 'bulk';

/** How one request to process one return ended. */
export type ProcessOutcome =
  | { readonly outcome: 'ok'; readonly codOrderId: string; readonly kind: ReturnKind; readonly units: ReturnTotals }
  /**
   * `kind` is absent when the request failed before its return was read; `codOrderId` names the order of an exchange
   * that failed before its return was found.
   */
  | (Failure & { readonly kind?: ReturnKind | undefined; readonly codOrderId?: string | undefined });

export interface ProcessReturnSignals<C> {
  /** Runs one request to process one return, traced and timed. */
  processing<T>(work: () => Promise<T>): Promise<T>;
  /** Told once per return asked for, after its transaction ended. */
  settled(ctx: C, returnId: string | undefined, mode: ProcessMode, outcome: ProcessOutcome): void;
}

export type ArrivedFirstEnd =
  { readonly outcome: 'ok' | 'unchanged'; readonly codOrderId: string; readonly variantId: string } | Failure;

export interface ArrivedFirstSignals<C> {
  arrivedFirstEnded(ctx: C, returnId: string, first: ArrivedFirst, end: ArrivedFirstEnd): void;
}
