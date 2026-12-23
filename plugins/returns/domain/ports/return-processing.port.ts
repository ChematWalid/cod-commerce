import type { ReturnKind, ReturnLine, TenantScope } from '@cod/shared';
import type { ReturnTotals } from '../split';
import type { ReturnCaller, ReturnedOrder } from './returned-orders.port';
import type { ReturnRecord } from './returns-store.port';

/** The team's notes on a return: a comment of its order, kept nowhere else (D5304). */
export interface ReturnNotes {
  add(caller: ReturnCaller, codOrderId: string, body: string, at: Date): Promise<void>;
}

/** What `return.processed` tells: the return, its order and where each variant's units went. */
export interface ProcessedReturn {
  readonly record: ReturnRecord;
  readonly order: ReturnedOrder;
  readonly lines: readonly ReturnLine[];
  readonly at: Date;
}

/** Where a processed return is published, in the caller's transaction. */
export interface ReturnEvents {
  processed(scope: TenantScope, processed: ProcessedReturn): Promise<void>;
}

/** Whether a member processed one return by hand, or several at once. */
export type ProcessMode = 'single' | 'bulk';

/** How one request to process one return ended. */
export type ProcessOutcome =
  | { readonly outcome: 'ok'; readonly codOrderId: string; readonly kind: ReturnKind; readonly units: ReturnTotals }
  | { readonly outcome: 'refused'; readonly code: string }
  /** `errorClass` only: a message may quote a buyer's data. */
  | { readonly outcome: 'failed'; readonly errorClass: string };

export interface ProcessReturnSignals<C> {
  /** Told once per return asked for, after its transaction ended. */
  settled(ctx: C, returnId: string, mode: ProcessMode, outcome: ProcessOutcome): void;
}
