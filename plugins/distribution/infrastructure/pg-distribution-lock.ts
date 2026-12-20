import { requestContextOf } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import { AssignmentSettingsEntity } from './assignment-settings.entity';

/**
 * Transaction-scoped, so it survives PgBouncer's transaction pooling; the `distribution:` prefix never meets another
 * plugin's keys (D4410).
 */
const BUSINESS_LOCK_SQL = "SELECT pg_advisory_xact_lock(hashtextextended('distribution:' || $1, 0))";

/** A business lock asked for outside a transaction: it would be released at once and serialise nothing. */
export class DistributionLockOutsideTransactionError extends Error {
  constructor() {
    super('The distribution business lock must be taken inside a transaction');
    this.name = 'DistributionLockOutsideTransactionError';
  }
}

/**
 * Serialises every automatic pick and rule create or reorder of one business (D4410) on a Postgres advisory lock; it
 * touches no tenant table (ADR 0002). Never take it after a `cod_order` row lock in the same transaction (m9).
 */
@Injectable()
export class PgDistributionLock {
  constructor(private readonly connection: TransactionalConnection) {}

  /** Holds the business's lock until the scope's transaction ends; throws outside a transaction. */
  async lockBusiness(scope: TenantScope): Promise<void> {
    // Any entity gives the repository of the transaction's query runner; the settings are what this lock guards.
    const repository = this.connection.getRepository(requestContextOf(scope), AssignmentSettingsEntity);
    if (repository.queryRunner?.isTransactionActive !== true) throw new DistributionLockOutsideTransactionError();
    await repository.query(BUSINESS_LOCK_SQL, [scope.businessId]);
  }
}
