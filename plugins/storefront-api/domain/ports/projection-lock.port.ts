import { DomainError } from '@cod/shared';
import type { StoreScope } from '../store-scope';
import type { OperationContext } from './operation-context';

/**
 * How long a writer may wait for its lock: `bounded` (an outbox delivery) gives up after
 * `PROJECTION_DELIVERY_LOCK_TIMEOUT_MS` with {@link ProjectionLockBusyError}, so it frees its pooled connection and the
 * outbox retries it later; `unbounded` (rebuild, backfill) waits as long as it takes.
 */
export type ProjectionLockWait = 'bounded' | 'unbounded';

/**
 * A bounded lock wait elapsed: another writer of the store or product (usually a rebuild) still holds it. Thrown, not
 * parked, so the outbox delivery backs off and retries (D3540).
 */
export class ProjectionLockBusyError extends DomainError {
  readonly code = 'storefront.projection-lock-busy';

  constructor() {
    super('The storefront projection lock is held by another writer; retry later');
  }
}

/**
 * The transaction-scoped locks that order the projection's writers (post-P3 audit, #362): every lock is held until
 * the transaction of `ctx` ends, so a writer that takes one after another writer reads the catalog only once that
 * writer committed. Each method refuses a context without a transaction. Lock order is always store, then product.
 */
export interface ProjectionLockPort {
  /**
   * Taken by a writer of one product's row (an outbox delivery) before it reads the product: exclusive on the
   * product, shared on the store, so writers of two products of a store run side by side and a store-wide writer
   * waits for both. Always a bounded wait.
   */
  lockProduct(ctx: OperationContext, scope: StoreScope, productId: string): Promise<void>;

  /**
   * Taken by a store-wide writer (rebuild, backfill, relist) before it reads: waits for, and holds off, every product
   * writer of the store.
   */
  lockStore(ctx: OperationContext, scope: StoreScope, wait: ProjectionLockWait): Promise<void>;
}
