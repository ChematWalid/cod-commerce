import type { StoreScope } from '../store-scope';
import type { OperationContext } from './operation-context';

/** Says, in the transaction `ctx` carries, that the store's delivery prices or places changed. */
export interface PriceNewsPort {
  pricesChanged(ctx: OperationContext, scope: StoreScope): Promise<void>;
}
