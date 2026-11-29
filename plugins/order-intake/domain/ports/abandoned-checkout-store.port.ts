import type {
  AbandonedCapture,
  AbandonedConversion,
  AbandonedListEntry,
  AbandonedListQuery,
  AbandonedUpserted,
} from '../abandoned-checkout';
import type { IntakeScope } from '../intake';
import type { OperationContext } from './operation-context.port';

/** The storefront's writes of `abandoned_checkout` (D3422), always for the signed store. */
export interface AbandonedCheckoutWriter {
  /**
   * Inserts the store's row for the capture's device and phone, or updates it when it is still `abandoned`; a
   * `converted` row is left as it is. Answers the row's id and status after the write.
   */
  upsert(ctx: OperationContext, scope: IntakeScope, capture: AbandonedCapture, at: Date): Promise<AbandonedUpserted>;
}

/** The intake transaction's write (D3422): joins `ctx`'s transaction. */
export interface AbandonedConversionPort {
  /** Marks the store's `abandoned` row of the buyer's device and phone `converted`, if there is one. */
  markConverted(ctx: OperationContext, scope: IntakeScope, conversion: AbandonedConversion): Promise<void>;
}

/** The merchant list's read (D3419): never another business's rows. */
export interface AbandonedCheckoutListPort {
  /** Up to `query.limit` rows of the business, newest first by `(createdAt, id)`, each with its keyset position. */
  list(ctx: OperationContext, query: AbandonedListQuery): Promise<readonly AbandonedListEntry[]>;
}

/** The retention purge's write (D3422), one business at a time. */
export interface AbandonedCheckoutPurgePort {
  /** Deletes the business's rows last written before `cutoff`; answers how many. */
  deleteUpdatedBefore(ctx: OperationContext, businessId: string, cutoff: Date): Promise<number>;
}

/** The businesses the purge walks: ids only, ascending. */
export interface AbandonedBusinessDirectoryPort {
  /** Up to `limit` business ids above `afterId` (all when absent), ascending. */
  businessIdsAfter(ctx: OperationContext, afterId: string | undefined, limit: number): Promise<readonly string[]>;
}
