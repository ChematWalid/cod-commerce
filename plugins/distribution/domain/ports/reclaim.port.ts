import type { TenantScope } from '@cod/shared';
import type { AssignmentOrders } from './assignment-orders.port';

/** An order the scan saw as stale, before any lock (the reclaim re-checks it under the row lock, M1). */
export interface ReclaimCandidate {
  readonly codOrderId: string;
  readonly assigneeId: string;
}

/** What a reclaim writes on an order it has locked and re-checked (D4415): moved or kept, the clock restarts (B3). */
export interface ReclaimMark {
  readonly assigneeId: string;
  readonly hops: number;
  readonly flagged: boolean;
  readonly at: Date;
}

/** The business's orders as reclaim scans and writes them (D4403, D4415). */
export interface ReclaimOrders extends AssignmentOrders {
  /** Up to `limit` assigned, unflagged `Pending` orders (M3) whose clock started before `cutoff`, oldest first. */
  reclaimCandidates(scope: TenantScope, cutoff: Date, limit: number): Promise<readonly ReclaimCandidate[]>;
  markReclaim(scope: TenantScope, codOrderId: string, mark: ReclaimMark): Promise<void>;
}

/** One transaction of a business: `work` runs with a scope that carries it (one per reclaimed order, M2). */
export interface ScopedTransactions {
  run<T>(scope: TenantScope, work: (tx: TenantScope) => Promise<T>): Promise<T>;
}

/** An order that used up its hops (D4415), as `order.assignment_flagged` carries it. Ids are decimal strings. */
export interface AssignmentFlag {
  readonly codOrderId: string;
  readonly storeId: string;
  readonly hops: number;
}

/** Announces an order that used up its hops (D4415); delivery to a manager is P7.S3's consumer. */
export interface AssignmentFlags {
  /** Writes the `order.assignment_flagged` event in the scope's transaction. */
  flagged(scope: TenantScope, flag: AssignmentFlag): Promise<void>;
}

/** One page of the platform's businesses for the reclaim run (m3). */
export interface BusinessPage {
  /** The page's active businesses, each with its own scope. */
  readonly scopes: readonly TenantScope[];
  /** The id to read the next page after, or undefined when this was the last page. */
  readonly nextAfter: string | undefined;
}

/** Every business of the platform, page by page, in id order. */
export interface BusinessPages {
  after(afterId: string | undefined): Promise<BusinessPage>;
}

/** What the reclaim reports (D4420): codes and ids only, never a buyer's details. */
export interface ReclaimSignals {
  /** An order was handed on (`moved`), stayed with its member (`kept`) or changed since the scan (`skipped`). */
  reclaimed(event: { readonly outcome: 'moved' | 'kept' | 'skipped' }): void;
  /** An order used up its hops; counted instead of `reclaimed`, never as well. */
  flagged(event: AssignmentFlag): void;
  /** A business (`codOrderId` null) or one order failed; the run goes on. */
  reclaimFailed(event: {
    readonly businessId: string;
    readonly codOrderId: string | null;
    readonly error: unknown;
  }): void;
  /** A business was skipped: its stored settings no longer parse (the merchant's data, not a failed run). */
  settingsInvalid(): void;
  /** Runs one whole reclaim run inside a span and times it. */
  running<T>(work: () => Promise<T>): Promise<T>;
}
