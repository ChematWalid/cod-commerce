import type { IntakeScope } from '../intake';
import type { BufferedVisit, VisitorHit, VisitorKind, VisitorSessionUpdate } from '../visitor';
import type { OperationContext } from './operation-context.port';

/** The beacon buffer's write side (D3417, D3423): never throws, since a buyer's page must not fail on analytics. */
export interface VisitorBufferPort {
  /** Marks the hit's device live in its store and appends the hit to the stream; drops it when Valkey is down. */
  record(hit: VisitorHit): Promise<void>;
}

/** The beacon buffer's read side, for the flush. */
export interface VisitorDrainPort {
  /**
   * Up to `count` of the oldest buffered entries after the entry `after` (from the first when `null`).
   * @throws when Valkey cannot be read: the run fails and retries.
   */
  oldest(count: number, after: string | null): Promise<readonly BufferedVisit[]>;
  /** Deletes the given entries once their rows are written. */
  remove(streamIds: readonly string[]): Promise<void>;
}

/** The live visitor count of one store (D3423). */
export interface LiveCounterPort {
  /** The devices of `storeId` seen within the live window before `now`. @throws when Valkey cannot be read. */
  count(storeId: string, now: Date): Promise<number>;
}

/** The per-device buckets of the visitor routes (D3410). */
export interface VisitorBucketsPort {
  /**
   * Takes one token of the device's bucket for `kind` and one of the store's bucket.
   * @throws a rate-limited error the API answers with 429 and `Retry-After` when one is empty
   */
  consume(kind: VisitorKind, scope: IntakeScope, deviceId: string): Promise<void>;
}

/** The flush's writes; each is idempotent, so a batch written twice keeps the same rows. */
export interface VisitorRowWriterPort {
  /** Inserts one `visitor_event` per visit, skipping an entry already written (keyed by its stream id). */
  insertEvents(ctx: OperationContext, visits: readonly { streamId: string; hit: VisitorHit }[]): Promise<void>;
  /** Inserts each device's `visitor_session`, or widens its first and last seen. */
  upsertSessions(ctx: OperationContext, sessions: readonly VisitorSessionUpdate[]): Promise<void>;
}

/** One purge batch: the expired rows it selected, and how many of them were still expired when deleted. */
export interface VisitorSessionPurgeBatch {
  readonly selected: number;
  readonly deleted: number;
}

/** The `visitor_session` retention's write (D3483), one business and one batch at a time. */
export interface VisitorSessionPurgePort {
  /** Deletes up to `limit` of the business's sessions last seen before `cutoff`, oldest `(lastSeenAt, id)` first. */
  deleteSeenBefore(
    ctx: OperationContext,
    businessId: string,
    cutoff: Date,
    limit: number,
  ): Promise<VisitorSessionPurgeBatch>;
}

/** Why a page view was written nowhere: Valkey above its shed ratio, or its store over the flush's budget (#355). */
export type VisitorDropReason = 'memory' | 'store_budget';

/** Counts dropped page views (`visitor_events_dropped_total`, labelled by reason). */
export interface VisitorDropMeter {
  dropped(reason: VisitorDropReason, count: number): void;
}
