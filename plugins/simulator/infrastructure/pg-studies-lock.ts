import { requestContextOf, RequestTenantScope, TenantTransaction } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { StudiesLock } from '../application/ports/studies.port';
import { SimulationEntity } from './simulation.entity';

const BUSINESS_LOCK_SQL = "SELECT pg_advisory_xact_lock(hashtextextended('simulations:' || $1, 0))";

@Injectable()
export class PgStudiesLock implements StudiesLock {
  constructor(
    private readonly transactions: TenantTransaction,
    private readonly connection: TransactionalConnection,
  ) {}

  async exclusively<T>(scope: TenantScope, work: (tx: TenantScope) => Promise<T>): Promise<T> {
    const ctx = requestContextOf(scope);
    if (ctx === undefined) throw new Error('A study scope carries no request context');
    return this.transactions.run(ctx, scope, async (txCtx) => {
      await this.connection.getRepository(txCtx, SimulationEntity).query(BUSINESS_LOCK_SQL, [scope.businessId]);
      return work(new RequestTenantScope(txCtx, scope.businessId));
    });
  }
}
