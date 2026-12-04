import type {
  AbandonedBuyer,
  AbandonedCapture,
  AbandonedConversion,
  AbandonedListEntry,
  AbandonedListQuery,
} from '../abandoned-checkout';
import type { IntakeScope } from '../intake';
import type { OperationContext } from './operation-context.port';

/** The storefront's writes of `abandoned_checkout` (D3422), always for the signed store. */
export interface AbandonedCheckoutWriter {
  /**
   * Inserts the store's row for the capture's device and phone, or updates it when it is still `abandoned`; a
   * `converted` row is left as it is (D3466).
   */
  upsert(ctx: OperationContext, scope: IntakeScope, capture: AbandonedCapture, at: Date): Promise<void>;
}

/** The intake transaction's writes (D3422, D3471, #342): each joins `ctx`'s transaction. */
export interface AbandonedConversionPort {
  /**
   * Marks the store's row of the buyer's device and phone `converted` (an `abandoned` or `on_hold` one), inserting it
   * from the draft's capture when no send came first, so a send that lands after the order finds it converted.
   */
  markConverted(ctx: OperationContext, scope: IntakeScope, conversion: AbandonedConversion): Promise<void>;

  /**
   * Marks the store's `abandoned` row of the held buyer `on_hold`, inserting the held form on hold when no send came
   * first, so a send that lands after the hold leaves it off the abandoned list (#342, D4509).
   */
  markOnHold(ctx: OperationContext, scope: IntakeScope, capture: AbandonedCapture, at: Date): Promise<void>;

  /** Turns the store's `on_hold` row of the buyer back to `abandoned` once its hold is discarded (D4509). */
  reopen(ctx: OperationContext, scope: IntakeScope, buyer: AbandonedBuyer, at: Date): Promise<void>;
}

/** The store-wide send cap (D3471): every send spends one token of its store's bucket. */
export interface AbandonedStoreBucketPort {
  /** Takes one token of the store's bucket. @throws a rate-limited error the API answers with 429 when it is empty. */
  consume(scope: IntakeScope): Promise<void>;
}

/** The merchant list's read (D3419): never another business's rows. */
export interface AbandonedCheckoutListPort {
  /** Up to `query.limit` rows of the business, newest first by `(createdAt, id)`, each with its keyset position. */
  list(ctx: OperationContext, query: AbandonedListQuery): Promise<readonly AbandonedListEntry[]>;
}

/** One purge batch: the expired rows it selected, and how many of them were still expired when deleted. */
export interface AbandonedPurgeBatch {
  readonly selected: number;
  readonly deleted: number;
}

/** The retention purge's write (D3422), one business and one batch at a time. */
export interface AbandonedCheckoutPurgePort {
  /** Deletes up to `limit` of the business's rows last written before `cutoff`, oldest `(updatedAt, id)` first. */
  deleteUpdatedBefore(
    ctx: OperationContext,
    businessId: string,
    cutoff: Date,
    limit: number,
  ): Promise<AbandonedPurgeBatch>;
}

/** The businesses the purge walks: ids only, ascending. */
export interface AbandonedBusinessDirectoryPort {
  /** Up to `limit` business ids above `afterId` (all when absent), ascending. */
  businessIdsAfter(ctx: OperationContext, afterId: string | undefined, limit: number): Promise<readonly string[]>;
}

/** Where the abandoned checkouts log a send they dropped, with its store and the error's name, never buyer data. */
export interface AbandonedCheckoutLogger {
  warn(message: string): void;
}
