import type { CoreId } from '../core-id';
import type { ProductSaleState } from '../sold-out';
import type { StoreScope } from '../store-scope';
import type { OperationContext } from './operation-context';

export interface SaleStatesPort {
  of(
    ctx: OperationContext,
    scope: StoreScope,
    productIds: readonly CoreId[],
  ): Promise<ReadonlyMap<CoreId, ProductSaleState>>;
}
