import type { TenantScope } from '@cod/shared';

/** A business's claimed idempotency key (D4300): what it was claimed for, and the order once placed. */
export interface ClaimedRequest {
  readonly bodyHash: string;
  /** The placed order's public id; null only inside the transaction that claimed the key. */
  readonly codOrderId: string | null;
}

/** The claims of dashboard placements, one per business and key, in the caller's transaction (D4300). */
export interface DashboardOrderRequestStore {
  /**
   * Claims `key` for the scope's business; false when it is claimed already. A claim still in flight is waited for, so
   * false always means a committed claim, and a claim never aborts the caller's transaction.
   */
  claim(scope: TenantScope, key: string, bodyHash: string): Promise<boolean>;
  find(scope: TenantScope, key: string): Promise<ClaimedRequest | null>;
  /** Records the order the claim placed. */
  fill(scope: TenantScope, key: string, codOrderId: string): Promise<void>;
}
