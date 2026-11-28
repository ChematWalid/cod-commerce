import { TenantTransaction } from '@cod/plugin-tenancy';
import { Injectable } from '@nestjs/common';
import { type RequestContext, TransactionalConnection } from '@vendure/core';
import { INTAKE_LOCK_KEYS } from '../domain/constants';
import type { IntakeScope } from '../domain/intake';
import type { IntakeTransactionPort, IntakeTx } from '../domain/ports/intake-transaction.port';
import { asOperationContext, type OperationContext } from '../domain/ports/operation-context.port';
import { CodOrderEntity } from './cod-order.entity';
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
  ) {}

  run<T>(ctx: OperationContext, scope: IntakeScope, work: (tx: IntakeTx) => Promise<T>): Promise<T> {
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
