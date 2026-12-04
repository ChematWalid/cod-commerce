import type { StoreId, TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { SpamRulesLock } from '../application/ports/spam-rules.port';
import { requestOf } from './request-of';
import { SpamRuleEntity } from './spam-rule.entity';

/**
 * Transaction-scoped, so it survives PgBouncer's transaction pooling. Store ids are global snowflakes, so the key needs
 * no business; the `spam-rules:` prefix never meets another plugin's keys.
 */
const STORE_LOCK_SQL = "SELECT pg_advisory_xact_lock(hashtextextended('spam-rules:' || $1, 0))";

/** A store lock asked for outside a transaction: it would be released at once and serialise nothing. */
export class SpamRulesLockOutsideTransactionError extends Error {
  constructor() {
    super('The spam rules store lock must be taken inside a transaction');
    this.name = 'SpamRulesLockOutsideTransactionError';
  }
}

/** {@link SpamRulesLock} on a Postgres advisory lock; it touches no tenant table (ADR 0002). */
@Injectable()
export class PgSpamRulesLock implements SpamRulesLock {
  constructor(private readonly connection: TransactionalConnection) {}

  async lockStore(tx: TenantScope, storeId: StoreId): Promise<void> {
    // Any entity gives the repository of the transaction's query runner; `SpamRuleEntity` is the one this lock guards.
    const repository = this.connection.getRepository(requestOf(tx), SpamRuleEntity);
    if (repository.queryRunner?.isTransactionActive !== true) throw new SpamRulesLockOutsideTransactionError();
    await repository.query(STORE_LOCK_SQL, [storeId]);
  }
}
