import { TenantTransaction } from '@cod/plugin-tenancy';
import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import type { ExportContext } from '../application/export-context';
import type { OrderExportUnitOfWork } from '../domain/ports/order-export.port';

type Ctx = ExportContext<RequestContext>;

/** {@link OrderExportUnitOfWork} on tenancy's transaction of the context's business: the work's context carries it. */
@Injectable()
export class OrderExportUnitOfWorkAdapter implements OrderExportUnitOfWork<Ctx> {
  constructor(private readonly transactions: TenantTransaction) {}

  run<T>(ctx: Ctx, work: (tx: Ctx) => Promise<T>): Promise<T> {
    return this.transactions.run(ctx.request, { businessId: ctx.businessId }, (request) => work({ ...ctx, request }));
  }
}
