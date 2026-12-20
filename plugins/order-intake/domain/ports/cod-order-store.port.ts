import type { NewCodOrder } from '../cod-order-record';
import type { BuyerSnapshot, IntakeClaim, IntakeScope } from '../intake';
import type { CodOrderStatus } from '../rows';
import type { OperationContext } from './operation-context.port';

/** The intake's reads and writes of the read model (ADR 0009 §9, D3409); every call joins `ctx`'s transaction. */
export interface CodOrderStore {
  /** The order or hold that already claimed `quoteHash` in the business, if any; none for a null hash (D4108). */
  findClaim(ctx: OperationContext, scope: IntakeScope, quoteHash: string | null): Promise<IntakeClaim | null>;

  /**
   * The buyer's order count and per-buyer uses of `offerIds` in the store, as pricing reads them (D3416).
   */
  buyerSnapshot(
    ctx: OperationContext,
    scope: IntakeScope,
    phoneE164: string,
    offerIds: readonly string[],
  ): Promise<BuyerSnapshot>;

  /**
   * Inserts the order and its lines; answers the `cod_order` id.
   *
   * @throws QuoteClaimConflictError when a concurrent intake claimed the same quote hash first.
   */
  insertOrder(ctx: OperationContext, order: NewCodOrder): Promise<string>;

  /** Adds one to the store's count of orders in `status`, creating the counter on first use. */
  bumpCounter(ctx: OperationContext, scope: IntakeScope, status: CodOrderStatus): Promise<void>;
}
