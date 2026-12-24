import { RequestTenantScope, TenantTransaction } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { ScopedTransactions } from '../domain/ports/scoped-transactions.port';
import { contextOf } from './scope-context';

/** {@link ScopedTransactions} over tenancy's {@link TenantTransaction} (tenant set in Postgres, ADR 0016 §6). */
@Injectable()
export class TenantScopedTransactions implements ScopedTransactions {
  constructor(private readonly transactions: TenantTransaction) {}

  run<T>(scope: TenantScope, work: (tx: TenantScope) => Promise<T>): Promise<T> {
    return this.transactions.run(contextOf(scope), scope, (txCtx) =>
      work(new RequestTenantScope(txCtx, scope.businessId)),
    );
  }
}
