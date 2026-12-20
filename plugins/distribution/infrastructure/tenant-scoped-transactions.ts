import { RequestTenantScope, requestContextOf, TenantTransaction } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { ScopedTransactions } from '../domain/ports/reclaim.port';

/** A scope without a request context: the reclaim's business pages always hand one, so this is a wiring fault. */
export class ScopeWithoutContextError extends Error {
  constructor() {
    super('A distribution scope carries no request context');
    this.name = 'ScopeWithoutContextError';
  }
}

/** {@link ScopedTransactions} over tenancy's {@link TenantTransaction} (tenant set in Postgres, ADR 0016 §6). */
@Injectable()
export class TenantScopedTransactions implements ScopedTransactions {
  constructor(private readonly transactions: TenantTransaction) {}

  run<T>(scope: TenantScope, work: (tx: TenantScope) => Promise<T>): Promise<T> {
    const ctx = requestContextOf(scope);
    if (ctx === undefined) throw new ScopeWithoutContextError();
    return this.transactions.run(ctx, scope, (txCtx) => work(new RequestTenantScope(txCtx, scope.businessId)));
  }
}
