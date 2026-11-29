import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { OperationContext } from '../domain/ports/operation-context';
import { PROJECTION_DELIVERY_LOCK_TIMEOUT_MS } from '../domain/constants';
import {
  ProjectionLockBusyError,
  type ProjectionLockPort,
  type ProjectionLockWait,
} from '../domain/ports/projection-lock.port';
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

/** Postgres's SQLSTATE for a lock wait that hit `lock_timeout` (`lock_not_available`). */
export const LOCK_NOT_AVAILABLE_SQLSTATE = '55P03';
/** Bounds the lock waits that follow, for this transaction only, and answers the setting it replaced. */
const BOUND_LOCK_WAIT_SQL =
  "SELECT current_setting('lock_timeout') AS previous, set_config('lock_timeout', $1, true) AS bounded";
/** Puts the transaction's `lock_timeout` back, so the delivery's own writes keep the configured behaviour. */
const RESTORE_LOCK_WAIT_SQL = "SELECT set_config('lock_timeout', $1, true) AS restored";

type RunSql = (sql: string, parameters: readonly string[]) => Promise<unknown>;

/** The SQLSTATE of a driver error, bare (`pg`) or wrapped in TypeORM's `QueryFailedError.driverError`. */
const sqlStateOf = (error: unknown): unknown => {
  if (typeof error !== 'object' || error === null) return undefined;
  const { code, driverError } = error as { code?: unknown; driverError?: unknown };
  if (code !== undefined) return code;
  return typeof driverError === 'object' && driverError !== null ? (driverError as { code?: unknown }).code : undefined;
};

/** True when `error` is Postgres giving up a lock wait at `lock_timeout`. */
export const isLockTimeout = (error: unknown): boolean => sqlStateOf(error) === LOCK_NOT_AVAILABLE_SQLSTATE;

/** The previous `lock_timeout` the bounding statement answered; Postgres's default (`0`, no limit) if unreadable. */
const previousOf = (rows: unknown): string => {
  const first: unknown = Array.isArray(rows) ? rows[0] : undefined;
  const previous = typeof first === 'object' && first !== null ? (first as { previous?: unknown }).previous : undefined;
  return typeof previous === 'string' ? previous : '0';
};

/**
 * {@link ProjectionLockPort} on Postgres transaction advisory locks (#362): transaction-scoped only, so they survive
 * PgBouncer's transaction pooling (ADR 0016). Store, then product, always in that order, so no two writers deadlock.
 * A product writer holds two locks, a store-wide writer one, so a large store's rebuild never fills the lock table.
 * A bounded wait sets a transaction-local `lock_timeout` around the lock statements only and maps a timeout to
 * {@link ProjectionLockBusyError}: a delivery blocked behind a rebuild must not keep a pooled worker connection
 * (D3540).
 */
@Injectable()
export class PgProjectionLock implements ProjectionLockPort {
  constructor(private readonly connection: TransactionalConnection) {}

  async lockProduct(ctx: OperationContext, scope: StoreScope, productId: string): Promise<void> {
    await this.withWait(this.queryIn(ctx), 'bounded', async (query) => {
      await query(PROJECTION_STORE_SHARED_LOCK_SQL, [scope.storeId]);
      await query(PROJECTION_PRODUCT_LOCK_SQL, [scope.storeId, productId]);
    });
  }

  async lockStore(ctx: OperationContext, scope: StoreScope, wait: ProjectionLockWait): Promise<void> {
    await this.withWait(this.queryIn(ctx), wait, (query) => query(PROJECTION_STORE_LOCK_SQL, [scope.storeId]));
  }

  private async withWait(
    query: RunSql,
    wait: ProjectionLockWait,
    lock: (query: RunSql) => Promise<unknown>,
  ): Promise<void> {
    if (wait === 'unbounded') {
      await lock(query);
      return;
    }
    const previous = previousOf(await query(BOUND_LOCK_WAIT_SQL, [`${String(PROJECTION_DELIVERY_LOCK_TIMEOUT_MS)}ms`]));
    try {
      await lock(query);
    } catch (error: unknown) {
      if (isLockTimeout(error)) throw new ProjectionLockBusyError();
      throw error;
    }
    await query(RESTORE_LOCK_WAIT_SQL, [previous]);
  }

  /** Runs SQL on the query runner of the transaction `ctx` carries; refuses a context without one. */
  private queryIn(ctx: OperationContext): RunSql {
    // Any entity gives the repository of the context's query runner; the projection's is the one these locks guard.
    const repository = this.connection.getRepository(toRequestContext(ctx), StorefrontProductEntity);
    if (repository.queryRunner?.isTransactionActive !== true) throw new ProjectionLockOutsideTransactionError();
    return (sql, parameters) => repository.query(sql, [...parameters]);
  }
}
