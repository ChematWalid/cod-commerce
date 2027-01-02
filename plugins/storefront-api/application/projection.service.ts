import { PROJECTION_REBUILD_PAGE_SIZE } from '../domain/constants';
import type { OperationContext } from '../domain/ports/operation-context';
import type { ProjectionLockPort } from '../domain/ports/projection-lock.port';
import type { ProjectionNewsPort } from '../domain/ports/projection-news.port';
import type { ProjectionRepositoryPort } from '../domain/ports/projection-repository.port';
import type { ProjectionSourcePort } from '../domain/ports/projection-source.port';
import type { StorefrontStore, StorefrontStorePort } from '../domain/ports/storefront-store.port';
import { projectionRowOf } from '../domain/projection-row';
import type { StoreScope } from '../domain/store-scope';

/** What the projection is kept with. */
export interface ProjectionPorts {
  readonly stores: StorefrontStorePort;
  readonly source: ProjectionSourcePort;
  readonly projection: ProjectionRepositoryPort;
  readonly locks: ProjectionLockPort;
  readonly news: ProjectionNewsPort;
}

/** Why a projection change did nothing: the store is gone, inactive, or not the business's. */
export type ProjectionSkip = 'store-unavailable';

const sameStore = (expected: StoreScope, actual: StoreScope): boolean =>
  expected.businessId === actual.businessId && expected.storeId === actual.storeId;

/**
 * Keeps the `storefront_product` projection of a store (D3205): reads go through a storefront context of the store
 * (catalog visibility, D3201), and reads and writes alike run in `writeCtx`, the outbox delivery's transaction.
 * Each change tells `storefront.rows_changed` in that transaction, so a list is expired only once its rows are in. Each method answers
 * `'store-unavailable'` when the store is unknown, archived, of a suspended business or of another business than
 * `scope` says, and then writes nothing.
 *
 * Every method first takes its lock in `writeCtx` (#362): a product's lock before that product is read, the store's
 * before a store-wide read. Concurrent deliveries of one product then read in commit order, so an older read can
 * never overwrite a newer row, and a rebuild never drops a row a delivery wrote while it walked. Deliveries wait a
 * bounded time and throw `ProjectionLockBusyError` (retried by the outbox); rebuild and backfill wait unbounded.
 */
export class ProjectionService {
  constructor(private readonly ports: ProjectionPorts) {}

  /** Rewrites the row of one product, or drops it when the product is gone or a draft. */
  async refreshProduct(
    writeCtx: OperationContext,
    scope: StoreScope,
    productId: string,
  ): Promise<ProjectionSkip | undefined> {
    const readable = await this.storeFor(writeCtx, scope);
    if (readable === undefined) return 'store-unavailable';
    const isPacked = await this.ports.source.isPacked(readable.ctx, scope, productId);
    if (isPacked) await this.ports.locks.lockStore(writeCtx, scope, 'bounded');
    else await this.ports.locks.lockProduct(writeCtx, scope, productId);
    const store = await this.storeFor(writeCtx, scope);
    if (store === undefined) return 'store-unavailable';
    await this.writeProduct(writeCtx, store, productId);
    if (isPacked) await this.markPacksHolding(writeCtx, store, productId);
    await this.ports.news.rowsChanged(writeCtx, scope);
    return undefined;
  }

  /** Drops the row of a deleted product; needs no read. */
  async removeProduct(writeCtx: OperationContext, scope: StoreScope, productId: string): Promise<void> {
    await this.ports.locks.lockProduct(writeCtx, scope, productId);
    await this.ports.projection.remove(writeCtx, scope, productId);
    await this.ports.news.rowsChanged(writeCtx, scope);
  }

  /**
   * Applies the store's current sold-out behaviour to every row, in one statement and with no product read: a store
   * settings change may have flipped it (D3205).
   */
  async relistStore(writeCtx: OperationContext, scope: StoreScope): Promise<ProjectionSkip | undefined> {
    // A relist runs in an outbox delivery: a bounded wait, retried by the outbox, never a held pooled connection.
    await this.ports.locks.lockStore(writeCtx, scope, 'bounded');
    const store = await this.storeFor(writeCtx, scope);
    if (store === undefined) return 'store-unavailable';
    await this.ports.projection.relist(writeCtx, scope, store.soldOutBehavior);
    await this.ports.news.rowsChanged(writeCtx, scope);
    return undefined;
  }

  /** Builds the rows of a store that has none yet; answers how many products were read, or why it did nothing. */
  async backfillIfEmpty(writeCtx: OperationContext, scope: StoreScope): Promise<number | ProjectionSkip> {
    await this.ports.locks.lockStore(writeCtx, scope, 'unbounded');
    if ((await this.ports.projection.count(writeCtx, scope)) > 0) return 0;
    return this.rebuildStore(writeCtx, scope);
  }

  /**
   * Rewrites the row of every live product of the store, page by page, then drops the rows of products the walk did
   * not meet, in the same transaction: a missed `deleted` delivery must not leave a ghost listed product. Answers how
   * many products were read.
   */
  async rebuildStore(writeCtx: OperationContext, scope: StoreScope): Promise<number | ProjectionSkip> {
    await this.ports.locks.lockStore(writeCtx, scope, 'unbounded');
    const store = await this.storeFor(writeCtx, scope);
    if (store === undefined) return 'store-unavailable';
    const walked: string[] = [];
    let after: string | null = null;
    do {
      const page = await this.ports.source.productIds(store.ctx, scope, after, PROJECTION_REBUILD_PAGE_SIZE);
      for (const productId of page.ids) await this.writeProduct(writeCtx, store, productId);
      walked.push(...page.ids);
      after = page.next;
    } while (after !== null);
    const removed = await this.ports.projection.removeAllExcept(writeCtx, store.scope, walked);
    if (walked.length + removed > 0) await this.ports.news.rowsChanged(writeCtx, scope);
    return walked.length;
  }

  private async writeProduct(writeCtx: OperationContext, store: ReadableStore, productId: string): Promise<void> {
    const source = await this.ports.source.productOf(store.ctx, productId);
    const row =
      source === undefined ? undefined : projectionRowOf(source.product, source.soldOut, store.soldOutBehavior);
    if (row === undefined) {
      await this.ports.projection.remove(writeCtx, store.scope, productId);
      return;
    }
    await this.ports.projection.save(writeCtx, store.scope, row);
  }

  private async markPacksHolding(writeCtx: OperationContext, store: ReadableStore, productId: string): Promise<void> {
    const { ctx, scope, soldOutBehavior } = store;
    const packs = await this.ports.source.packsHolding(ctx, scope, productId);
    for (const soldOut of [true, false]) {
      const productIds = packs.filter((pack) => pack.soldOut === soldOut).map((pack) => pack.productId);
      if (productIds.length === 0) continue;
      await this.ports.projection.markSoldOut(writeCtx, scope, { productIds, soldOut, soldOutBehavior });
    }
  }

  /** The storefront context of the scope's store, when it is available and the scope's business owns it. */
  private async storeFor(writeCtx: OperationContext, scope: StoreScope): Promise<ReadableStore | undefined> {
    const ctx = await this.ports.stores.contextFor(scope.storeId, writeCtx);
    if (ctx === undefined) return undefined;
    const store = this.ports.stores.storeOf(ctx);
    return sameStore(scope, store.scope) ? { ...store, ctx } : undefined;
  }
}

/** A store and the storefront context its catalog is read with. */
interface ReadableStore extends StorefrontStore {
  readonly ctx: OperationContext;
}
