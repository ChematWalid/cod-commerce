import { setTimeout as sleep } from 'node:timers/promises';
import { TenantTransaction } from '@cod/plugin-tenancy';
import { lockConflictCodeOf } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { type RequestContext, TransactionalConnection } from '@vendure/core';
import { INTAKE_LOCK_KEYS, INTAKE_RETRY_BASE_DELAY_MS, INTAKE_TRANSACTION_MAX_TRIES } from '../domain/constants';
import type { IntakeScope } from '../domain/intake';
import type { IntakeTransactionPort, IntakeTx } from '../domain/ports/intake-transaction.port';
import { asOperationContext, type OperationContext } from '../domain/ports/operation-context.port';
import { CodOrderEntity } from './cod-order.entity';
import { OrderDbConflictSignals } from './order-db-conflict.signals';
import { toRequestContext } from './request-context';

/**
 * The one raw statement of this file (a `RAW_DATA_ACCESS_FILES` entry): a transaction advisory lock, which touches no
 * table. Transaction-scoped, so it survives PgBouncer's transaction pooling and is released by commit or rollback.
 */
const ADVISORY_LOCK_SQL = 'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))';

/**
 * {@link IntakeTransactionPort} over tenancy's `TenantTransaction` (pattern of rbac's adapter), with the intake's two
 * advisory locks (D3405). Every key names the business, so two businesses never wait for each other; a 64-bit key
 * collision only serialises two unrelated intakes.
 */
@Injectable()
export class TenantIntakeTransaction implements IntakeTransactionPort {
  constructor(
    private readonly transactions: TenantTransaction,
    private readonly connection: TransactionalConnection,
    private readonly signals: OrderDbConflictSignals,
  ) {}

  /**
   * Runs `work` in its own transaction, again from the start when Postgres aborts it on a lock conflict (D5118), so
   * `work` may run {@link INTAKE_TRANSACTION_MAX_TRIES} times and does nothing outside the database. Inside a caller's
   * transaction (a dashboard create or duplicate) it runs once: that transaction is already aborted, its owner answers.
   */
  async run<T>(ctx: OperationContext, scope: IntakeScope, work: (tx: IntakeTx) => Promise<T>): Promise<T> {
    if (this.joinsTransaction(ctx)) return this.once(ctx, scope, work);
    for (let tries = 1; ; tries += 1) {
      try {
        return await this.once(ctx, scope, work);
      } catch (error: unknown) {
        const code = lockConflictCodeOf(error);
        if (code === undefined) throw error;
        const retries = tries < INTAKE_TRANSACTION_MAX_TRIES;
        this.signals.conflicted(retries ? 'retried' : 'gave_up', code);
        if (!retries) throw error;
        await sleep(INTAKE_RETRY_BASE_DELAY_MS * tries * (1 + Math.random()));
      }
    }
  }

  /** Whether `ctx` already carries an open transaction, which this one would join. */
  private joinsTransaction(ctx: OperationContext): boolean {
    const { queryRunner } = this.connection.getRepository(toRequestContext(ctx), CodOrderEntity);
    return queryRunner?.isTransactionActive === true;
  }

  private once<T>(ctx: OperationContext, scope: IntakeScope, work: (tx: IntakeTx) => Promise<T>): Promise<T> {
    return this.transactions.run(toRequestContext(ctx), scope, (txCtx) =>
      work({
        ctx: asOperationContext(txCtx),
        lockQuote: (quoteHash) => this.lock(txCtx, [INTAKE_LOCK_KEYS.quote, scope.businessId, quoteHash]),
        lockBuyer: (phone) => this.lock(txCtx, [INTAKE_LOCK_KEYS.buyer, scope.businessId, scope.storeId, phone]),
      }),
    );
  }

  private async lock(txCtx: RequestContext, parts: readonly string[]): Promise<void> {
    // Any entity gives the repository of the transaction's query runner; `cod_order` is what the locks guard.
    await this.connection.getRepository(txCtx, CodOrderEntity).query(ADVISORY_LOCK_SQL, [parts.join(':')]);
  }
}
