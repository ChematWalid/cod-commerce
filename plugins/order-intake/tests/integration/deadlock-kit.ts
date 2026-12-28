import type { INestApplication } from '@nestjs/common';
import { StockLevel, StockLevelService, TransactionalConnection } from '@vendure/core';
import type { QueryRunner } from 'typeorm';
import { vi } from 'vitest';
import { JOIN_AS_COUNTING_SQL } from '../../infrastructure/vendure/stock-row-locks';
import { sql } from './order-intake-http-kit';

export const ORDER_QUEUE = 'pg_advisory_xact_lock_shared(6102';
export const COUNTING_QUEUE = 'pg_advisory_xact_lock(6102';

/** How long a test waits for a request to block on a row lock, in {@link LOCK_WAIT_STEP_MS} steps: 10 s. */
const LOCK_WAIT_STEPS = 200;
const LOCK_WAIT_STEP_MS = 50;

export const untilOneWaitsOnALock = (app: INestApplication, table: string): Promise<void> =>
  untilSessionsWaitOnALock(app, table, 1);

export async function untilSessionsWaitOnALock(app: INestApplication, table: string, sessions: number): Promise<void> {
  const waiting = `SELECT count(*)::int AS n FROM pg_stat_activity
    WHERE datname = current_database() AND pid <> pg_backend_pid() AND wait_event_type = 'Lock' AND query LIKE $1`;
  for (let step = 0; step < LOCK_WAIT_STEPS; step += 1) {
    const [row] = await sql<{ n: number }>(app, waiting, [`%${table}%`]);
    if (Number(row?.n) >= sessions) return;
    await new Promise((resolve) => setTimeout(resolve, LOCK_WAIT_STEP_MS));
  }
  throw new Error(`fewer than ${String(sessions)} requests waited on a lock`);
}

/** Starts `requests` one after another while another connection holds the stock of `variantId`, then lets them go on. */
export async function whileStockIsHeld<T>(
  app: INestApplication,
  variantId: string,
  requests: readonly (() => Promise<T>)[],
): Promise<T[]> {
  const holder = app.get(TransactionalConnection).rawConnection.createQueryRunner();
  await holder.connect();
  await holder.startTransaction();
  try {
    await holder.query('SELECT id FROM stock_level WHERE "productVariantId" = $1 FOR UPDATE', [variantId]);
    const running: Promise<T>[] = [];
    for (const request of requests) {
      running.push(request());
      await untilSessionsWaitOnALock(app, 'stock_level', running.length);
    }
    await holder.commitTransaction();
    return await Promise.all(running);
  } finally {
    if (holder.isTransactionActive) await holder.rollbackTransaction();
    await holder.release();
  }
}

export interface CountingStart {
  readonly variantId: string;
  readonly onHand: number;
  readonly waitingSessions?: number;
  readonly holdOpenOrders?: (counting: QueryRunner) => Promise<unknown>;
}

export async function whileCountingStarts<T>(
  app: INestApplication,
  { variantId, onHand, waitingSessions = 1, holdOpenOrders }: CountingStart,
  request: () => Promise<T>,
): Promise<T> {
  const counting = app.get(TransactionalConnection).rawConnection.createQueryRunner();
  await counting.connect();
  await counting.startTransaction();
  try {
    await counting.query(JOIN_AS_COUNTING_SQL, [variantId]);
    const answering = request();
    await untilSessionsWaitOnALock(app, ORDER_QUEUE, waitingSessions);
    await counting.query(`UPDATE product_variant SET "trackInventory" = 'TRUE' WHERE id = $1`, [variantId]);
    await counting.query('UPDATE stock_level SET "stockOnHand" = $2 WHERE "productVariantId" = $1', [
      variantId,
      onHand,
    ]);
    await holdOpenOrders?.(counting);
    await counting.commitTransaction();
    return await answering;
  } finally {
    if (counting.isTransactionActive) await counting.rollbackTransaction();
    await counting.release();
  }
}

/**
 * Makes the app's stock locks look for a deadlock after 5 s, not 1 s. Postgres looks once per wait, so the cycle must
 * be closed by then, also on a loaded host. @returns the undo.
 */
function slowDeadlockCheck(app: INestApplication): () => void {
  const levels = app.get(StockLevelService);
  const lock = levels.lockStockLevelsForVariants.bind(levels);
  const spy = vi.spyOn(levels, 'lockStockLevelsForVariants').mockImplementation(async (ctx, variantIds) => {
    await app.get(TransactionalConnection).getRepository(ctx, StockLevel).query("SET LOCAL deadlock_timeout = '5s'");
    return lock(ctx, variantIds);
  });
  return () => {
    spy.mockRestore();
  };
}

/** The rows the two transactions fight over: the offer counter `request` locks first and the stock it locks next. */
export interface ContestedRows {
  readonly offerId: string;
  readonly variantId: string;
}

/**
 * Runs `request` into one real 40P01: another connection holds the variant's stock, `request` takes the offer's
 * counter and waits for that stock, then the other connection asks for the counter. `request` alone looks for the
 * cycle in time, so Postgres always aborts it, and the other connection commits as soon as it has the counter.
 */
export async function deadlockedOnce<T>(
  app: INestApplication,
  { offerId, variantId }: ContestedRows,
  request: () => Promise<T>,
): Promise<T> {
  const other = app.get(TransactionalConnection).rawConnection.createQueryRunner();
  const restore = slowDeadlockCheck(app);
  await other.connect();
  await other.startTransaction();
  try {
    await other.query("SET LOCAL deadlock_timeout = '60s'");
    await other.query('SELECT id FROM stock_level WHERE "productVariantId" = $1 FOR UPDATE', [variantId]);
    const answering = request();
    await untilOneWaitsOnALock(app, 'stock_level');
    await other.query('SELECT id FROM offers_offer WHERE id = $1 FOR UPDATE', [offerId]);
    await other.commitTransaction();
    return await answering;
  } finally {
    if (other.isTransactionActive) await other.rollbackTransaction();
    await other.release();
    restore();
  }
}

/** The `order_db_conflict` lines a spied `Logger.warn` received, parsed. */
export const conflictLinesOf = (warn: { mock: { calls: unknown[][] } }): unknown[] =>
  warn.mock.calls
    .map(([line]) => String(line))
    .filter((line) => line.includes('"order_db_conflict"'))
    .map((line) => JSON.parse(line) as unknown);
