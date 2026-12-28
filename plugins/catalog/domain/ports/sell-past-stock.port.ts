import type { CoreId } from '../core-id';
import type { StoreScope } from '../store-scope';
import type { OperationContext } from './operation-context';

export interface SellPastStockPort {
  follow(ctx: OperationContext, scope: StoreScope, productId: CoreId): Promise<void>;
}
