import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { OperationContext } from '../domain/ports/operation-context';
import type { ProjectionLockPort } from '../domain/ports/projection-lock.port';
import type { StoreScope } from '../domain/store-scope';
import { toRequestContext } from './request-scope';
import { StorefrontProductEntity } from './storefront-product.entity';

/**
 * The 64-bit key of a store's projection lock, `$1` being the store id. Store and product ids are global, so a key
 * needs no business; the `storefront-projection-` prefixes never meet collections' or catalog's keys.
 */
export const PROJECTION_STORE_KEY_SQL = "hashtextextended('storefront-projection-store:' || $1, 0)";
/** The key of one product's projection lock in one store, `$1` the store id and `$2` the product id. */
export const PROJECTION_PRODUCT_KEY_SQL = "hashtextextended('storefront-projection-product:' || $1 || ':' || $2, 0)";

/** A product writer's share of its store's lock: many at once, but none while a store-wide writer holds it. */
export const PROJECTION_STORE_SHARED_LOCK_SQL = `SELECT pg_advisory_xact_lock_shared(${PROJECTION_STORE_KEY_SQL})`;
/** A store-wide writer's lock: waits for every product writer of the store. */
export const PROJECTION_STORE_LOCK_SQL = `SELECT pg_advisory_xact_lock(${PROJECTION_STORE_KEY_SQL})`;
/** One product's exclusive lock. */
export const PROJECTION_PRODUCT_LOCK_SQL = `SELECT pg_advisory_xact_lock(${PROJECTION_PRODUCT_KEY_SQL})`;

/** A projection lock asked for outside a transaction: it would be released at once and order nothing. */
export class ProjectionLockOutsideTransactionError extends Error {
  constructor() {
    super('The storefront projection lock must be taken inside a transaction');
    this.name = 'ProjectionLockOutsideTransactionError';
  }
}

/**
 * {@link ProjectionLockPort} on Postgres transaction advisory locks (#362): transaction-scoped only, so they survive
 * PgBouncer's transaction pooling (ADR 0016). Store, then product, always in that order, so no two writers deadlock.
 * A product writer holds two locks, a store-wide writer one, so a large store's rebuild never fills the lock table.
 */
@Injectable()
export class PgProjectionLock implements ProjectionLockPort {
  constructor(private readonly connection: TransactionalConnection) {}

  async lockProduct(ctx: OperationContext, scope: StoreScope, productId: string): Promise<void> {
    const query = this.queryIn(ctx);
    await query(PROJECTION_STORE_SHARED_LOCK_SQL, [scope.storeId]);
    await query(PROJECTION_PRODUCT_LOCK_SQL, [scope.storeId, productId]);
  }

  async lockStore(ctx: OperationContext, scope: StoreScope): Promise<void> {
    await this.queryIn(ctx)(PROJECTION_STORE_LOCK_SQL, [scope.storeId]);
  }

  /** Runs SQL on the query runner of the transaction `ctx` carries; refuses a context without one. */
  private queryIn(ctx: OperationContext): (sql: string, parameters: readonly string[]) => Promise<unknown> {
    // Any entity gives the repository of the context's query runner; the projection's is the one these locks guard.
    const repository = this.connection.getRepository(toRequestContext(ctx), StorefrontProductEntity);
    if (repository.queryRunner?.isTransactionActive !== true) throw new ProjectionLockOutsideTransactionError();
    return (sql, parameters) => repository.query(sql, [...parameters]);
  }
}
