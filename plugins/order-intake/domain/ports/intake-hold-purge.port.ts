import type { OperationContext } from './operation-context.port';

/** One purge batch: the expired holds it selected, and how many were still expired when deleted. */
export interface IntakeHoldPurgeBatch {
  readonly selected: number;
  readonly deleted: number;
}

/** The `intake_hold` expiry's write (D4515), one business and one batch at a time. */
export interface IntakeHoldPurgePort {
  /** Deletes up to `limit` of the business's holds whose `expiresAt` is before `now`, oldest first. */
  deleteExpired(ctx: OperationContext, businessId: string, now: Date, limit: number): Promise<IntakeHoldPurgeBatch>;
}
