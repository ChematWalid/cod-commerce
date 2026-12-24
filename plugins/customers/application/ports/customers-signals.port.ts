import type { CustomerBlockView } from '@cod/shared';

/** What one projection delivery did: written, nothing to count, unreadable (parked) or thrown (retried). */
export type ProjectionEventOutcome = 'applied' | 'skipped' | 'parked' | 'failed';

/**
 * How a block ended: a new ban, a ban that stood already, a typed refusal (403/404), a fault, or `audit_failed`: a
 * block or unblock that committed but could not be recorded.
 */
export type BlockOutcome = 'banned' | 'already_banned' | 'refused' | 'failed' | 'audit_failed';

/** How a block's unshipped orders fared. */
export type BlockCancels = Omit<CustomerBlockView, 'created'>;

/** How one business fared in the nightly rebuild. */
export type RebuildBusinessOutcome = 'rebuilt' | 'failed';

/** How one nightly rebuild pass ended: at the last business, or at its time budget with the rest left for the next run. */
export type RebuildRunOutcome = 'complete' | 'stopped';

/** The customers use cases' operational signals: outcomes and counts only, never who, which store or which buyer. */
export interface CustomersSignals {
  /** One projection delivery ended with `outcome`. */
  projectionEvent(outcome: ProjectionEventOutcome): void;
  /** One block ended with `outcome`. */
  blockEnded(outcome: BlockOutcome): void;
  /** A block's cancels of unshipped orders, counted by outcome. */
  blockCancelled(cancels: BlockCancels): void;
  /** Counts one business of the nightly rebuild that ended with `outcome`. */
  rebuildBusiness(outcome: RebuildBusinessOutcome): void;
  /** Counts one nightly rebuild run that ended with `outcome`. */
  rebuildRun(outcome: RebuildRunOutcome): void;
  /** Runs `work` in a span named `name`, marked failed when it throws. */
  traced<T>(name: string, work: () => Promise<T>): Promise<T>;
}

/** Injection token of {@link CustomersSignals}. */
export const CUSTOMERS_SIGNALS: unique symbol = Symbol('CustomersSignals');
