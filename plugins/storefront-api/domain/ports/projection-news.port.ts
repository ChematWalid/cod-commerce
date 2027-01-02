import type { StoreScope } from '../store-scope';
import type { OperationContext } from './operation-context';

/** Says, in the transaction `ctx` carries, that the rows a store's lists are read from changed. */
export interface ProjectionNewsPort {
  rowsChanged(ctx: OperationContext, scope: StoreScope): Promise<void>;
}
