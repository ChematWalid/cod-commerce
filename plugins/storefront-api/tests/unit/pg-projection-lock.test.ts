import type { TransactionalConnection } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { PROJECTION_DELIVERY_LOCK_TIMEOUT_MS } from '../../domain/constants';
import { asOperationContext } from '../../domain/ports/operation-context';
import { ProjectionLockBusyError } from '../../domain/ports/projection-lock.port';
import {
  isLockTimeout,
  PgProjectionLock,
  PROJECTION_PRODUCT_LOCK_SQL,
  PROJECTION_STORE_LOCK_SQL,
  PROJECTION_STORE_SHARED_LOCK_SQL,
} from '../../infrastructure/pg-projection-lock';
import { STORE_A } from '../fakes/fake-storefront';

const CTX = asOperationContext({ transaction: 'delivery' });
const PREVIOUS_TIMEOUT = '0';

interface Statement {
  readonly sql: string;
  readonly parameters: readonly unknown[];
}

/** A connection whose transaction records each statement and fails the one `failOn` matches. */
function lockOver(failOn?: { sql: string; error: Error }) {
  const statements: Statement[] = [];
  const repository = {
    queryRunner: { isTransactionActive: true },
    query: (sql: string, parameters: unknown[]): Promise<unknown> => {
      statements.push({ sql, parameters });
      if (failOn?.sql === sql) return Promise.reject(failOn.error);
      return Promise.resolve([{ previous: PREVIOUS_TIMEOUT }]);
    },
  };
  const connection = { getRepository: () => repository } as unknown as TransactionalConnection;
  return { lock: new PgProjectionLock(connection), statements };
}

/** A lock wait at `lock_timeout`, as TypeORM wraps it (`QueryFailedError.driverError`). */
const lockTimeout = Object.assign(new Error('canceling statement due to lock timeout'), {
  driverError: { code: '55P03' },
});

describe('PgProjectionLock bounded waits (D3540)', () => {
  it("bounds a product writer's waits, takes store then product, and restores the previous lock_timeout", async () => {
    // Arrange
    const { lock, statements } = lockOver();

    // Act
    await lock.lockProduct(CTX, STORE_A, '7');

    // Assert
    expect(statements.map((statement) => statement.sql)).toEqual([
      expect.stringContaining("set_config('lock_timeout', $1, true)"),
      PROJECTION_STORE_SHARED_LOCK_SQL,
      PROJECTION_PRODUCT_LOCK_SQL,
      expect.stringContaining("set_config('lock_timeout', $1, true)"),
    ]);
    expect(statements[0]?.parameters).toEqual([`${String(PROJECTION_DELIVERY_LOCK_TIMEOUT_MS)}ms`]);
    expect(statements[3]?.parameters).toEqual([PREVIOUS_TIMEOUT]);
  });

  it('turns a lock timeout into the retryable busy error', async () => {
    // Arrange
    const { lock } = lockOver({ sql: PROJECTION_STORE_SHARED_LOCK_SQL, error: lockTimeout });

    // Act / Assert
    await expect(lock.lockProduct(CTX, STORE_A, '7')).rejects.toBeInstanceOf(ProjectionLockBusyError);
  });

  it('turns a timeout of a bounded store lock (a relist) into the busy error too', async () => {
    // Arrange
    const { lock } = lockOver({
      sql: PROJECTION_STORE_LOCK_SQL,
      error: Object.assign(new Error('lock timeout'), { code: '55P03' }),
    });

    // Act / Assert
    await expect(lock.lockStore(CTX, STORE_A, 'bounded')).rejects.toBeInstanceOf(ProjectionLockBusyError);
  });

  it('rethrows any other failure unchanged', async () => {
    // Arrange
    const broken = Object.assign(new Error('connection reset'), { code: '08006' });
    const { lock } = lockOver({ sql: PROJECTION_PRODUCT_LOCK_SQL, error: broken });

    // Act / Assert
    await expect(lock.lockProduct(CTX, STORE_A, '7')).rejects.toBe(broken);
  });

  it('lets a rebuild wait for the store lock without any timeout', async () => {
    // Arrange
    const { lock, statements } = lockOver();

    // Act
    await lock.lockStore(CTX, STORE_A, 'unbounded');

    // Assert
    expect(statements).toEqual([{ sql: PROJECTION_STORE_LOCK_SQL, parameters: [STORE_A.storeId] }]);
  });
});

describe('isLockTimeout', () => {
  it.each([
    ['a bare pg error', { code: '55P03' }, true],
    ['a wrapped QueryFailedError', lockTimeout, true],
    ['a deadlock', { code: '40P01' }, false],
    ['a plain error', new Error('boom'), false],
    ['a non-object', '55P03', false],
  ])('answers %s', (_name, error, expected) => {
    expect(isLockTimeout(error)).toBe(expected);
  });
});
