import {
  asOperationContext,
  BusinessStoreDirectory,
  requestContextOf,
  RequestTenantScope,
  TenantTransaction,
} from '@cod/plugin-tenancy';
import { type TenantScope, toSnowflake } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { RequestContextService } from '@vendure/core';
import type { CustomerBusinesses, CustomerTransactions } from '../application/ports/customer-projection.port';

/** {@link CustomerTransactions} over tenancy's {@link TenantTransaction}: the work runs on the transaction's context. */
@Injectable()
export class TenantCustomerTransactions implements CustomerTransactions {
  constructor(private readonly transactions: TenantTransaction) {}

  run<T>(scope: TenantScope, work: (tx: TenantScope) => Promise<T>): Promise<T> {
    const ctx = requestContextOf(scope);
    if (ctx === undefined) throw new Error('A customers scope carries no request context');
    return this.transactions.run(ctx, scope, (txCtx) => work(new RequestTenantScope(txCtx, scope.businessId)));
  }
}

/** {@link CustomerBusinesses} on tenancy's platform-wide directory, each business with an admin scope of its own. */
@Injectable()
export class TenancyCustomerBusinesses implements CustomerBusinesses {
  constructor(
    @Inject(BusinessStoreDirectory) private readonly directory: BusinessStoreDirectory,
    @Inject(RequestContextService) private readonly contexts: RequestContextService,
  ) {}

  async after(afterId: string | undefined, limit: number): Promise<readonly TenantScope[]> {
    const ctx = await this.contexts.create({ apiType: 'admin' });
    const after = afterId === undefined ? undefined : toSnowflake(afterId);
    const businesses = await this.directory.allBusinessIds(asOperationContext(ctx), after, limit);
    return businesses.map(({ id }) => new RequestTenantScope(ctx, id));
  }
}
