import type { StoreScope } from '../store-scope';
import type { OperationContext } from './operation-context';

/**
 * The transaction-scoped locks that order the projection's writers (post-P3 audit, #362): every lock is held until
 * the transaction of `ctx` ends, so a writer that takes one after another writer reads the catalog only once that
 * writer committed. Each method refuses a context without a transaction. Lock order is always store, then product.
 */
export interface ProjectionLockPort {
  /**
   * Taken by a writer of one product's row before it reads the product: exclusive on the product, shared on the
   * store, so writers of two products of a store run side by side and a store-wide writer waits for both.
   */
  lockProduct(ctx: OperationContext, scope: StoreScope, productId: string): Promise<void>;

  /** Taken by a store-wide writer (rebuild, relist) before it reads: waits for, and holds off, every product writer. */
  lockStore(ctx: OperationContext, scope: StoreScope): Promise<void>;
}
