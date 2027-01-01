import { RequestTenantScope, TenantTransaction } from '@cod/plugin-tenancy';
import { type TenantScope, toBusinessId } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { RequestContextService } from '@vendure/core';
import type { BusinessTransactions } from '../../domain/ports/due-expense-run.port';

@Injectable()
export class BusinessTransactionsAdapter implements BusinessTransactions {
  constructor(
    private readonly contexts: RequestContextService,
    private readonly transactions: TenantTransaction,
  ) {}

  async run<T>(id: string, work: (tx: TenantScope) => Promise<T>): Promise<T> {
    const businessId = toBusinessId(id);
    const ctx = await this.contexts.create({ apiType: 'admin' });
    return this.transactions.run(ctx, { businessId }, (txCtx) => work(new RequestTenantScope(txCtx, businessId)));
  }
}
