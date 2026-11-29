import type { StoreId, TenantScope } from '@cod/shared';
import type { OperationContext } from './operation-context.port';

/** A business and the store a buyer orders in: buyer history is per store, as offers are (D3416). */
export interface BuyerStoreScope extends TenantScope {
  readonly storeId: StoreId;
}

/**
 * A buyer's past orders in one store, read from the `cod_order` read model (D3416): the source of the offers' buyer
 * history and per-buyer usage, and of the intake's re-read under the phone lock (D3405). Cancelled orders never count.
 * Every call joins the transaction `ctx` carries.
 */
export interface BuyerHistoryPort {
  /** The buyer's non-cancelled orders in the store, by E.164 phone. */
  orderCountOf(ctx: OperationContext, scope: BuyerStoreScope, phoneE164: string): Promise<number>;

  /** Uses of each of `offerIds` over the buyer's non-cancelled orders in the store; a never-used offer is left out. */
  perBuyerUses(
    ctx: OperationContext,
    scope: BuyerStoreScope,
    offerIds: readonly string[],
    phoneE164: string,
  ): Promise<ReadonlyMap<string, number>>;
}
