import { RequestTenantScope, type TenantRepository, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import { EXPORT_JOB_STATUSES, type ExportJobStatus, type TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { AdministratorService, type RequestContext } from '@vendure/core';
import { In, Not } from 'typeorm';
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity';
import type { ExportContext } from '../application/export-context';
import { isDeliveryTemplate, type OrderExportJobRequest, orderExportJobRequestSchema } from '../domain/order-export';
import type { NewOrderExportJob, OrderExportJob, OrderExportJobsPort } from '../domain/ports/order-export.port';
import { OrderExportJobEntity } from './order-export-job.entity';
import { administratorIdOf } from './settings-activity.adapter';

type Ctx = ExportContext<RequestContext>;
type JobPatch = QueryDeepPartialEntity<OrderExportJobEntity>;

/** Rows that are over: nothing changes them again. */
const TERMINAL: readonly ExportJobStatus[] = ['done', 'failed'];

const isStatus = (value: string): value is ExportJobStatus =>
  (EXPORT_JOB_STATUSES as readonly string[]).includes(value);

/** A stored row as the use cases read it; a request that no longer reads is `null`, so the worker fails the row. */
function jobOf(row: OrderExportJobEntity, callerId: number | null): OrderExportJob {
  const request = orderExportJobRequestSchema.safeParse(row.request);
  return {
    id: row.id,
    storeId: String(row.storeId),
    status: isStatus(row.status) ? row.status : 'failed',
    format: row.format === 'xlsx' ? 'xlsx' : 'csv',
    request: request.success ? request.data : null,
    rowCount: row.rowCount,
    errorCode: row.errorCode,
    deliveries: isDeliveryTemplate((row.request as { template?: unknown } | null)?.template),
    isCallers: callerId !== null && row.actorAdministratorId === callerId,
  };
}

/**
 * The search text (a buyer name or phone) leaves a row once it is over: only a queued row's worker reads its query
 * again, and the row outlives its file (D3520).
 */
const WITHOUT_SEARCH_SQL = `"request" #- '{query,q}'`;
const withoutSearch = (request: OrderExportJobRequest): OrderExportJobRequest => ({
  ...request,
  query: { ...request.query, q: undefined },
});

const scopeOf = (ctx: Ctx): TenantScope => new RequestTenantScope(ctx.request, ctx.businessId);
const openRow = (id: string) => ({ id, status: Not(In([...TERMINAL])) });

/**
 * {@link OrderExportJobsPort} on `order_export_job` through `TenantRepository` (ADR 0002): every call matches the
 * context's business only, joins the transaction its request carries, and never changes a `done` or `failed` row.
 * `markFailed` and `touch` take the row's own scope, for the worker's last attempt and the reconciler (no request).
 */
@Injectable()
export class OrderExportJobStore implements OrderExportJobsPort<Ctx> {
  private readonly rows: TenantRepository<OrderExportJobEntity>;

  constructor(
    factory: TenantRepositoryFactory,
    private readonly administrators: AdministratorService,
  ) {
    this.rows = factory.for(OrderExportJobEntity);
  }

  async create(ctx: Ctx, job: NewOrderExportJob): Promise<void> {
    await this.rows.insert(scopeOf(ctx), {
      id: job.id,
      storeId: job.storeId,
      status: job.status,
      format: job.format,
      request: job.status === 'queued' ? job.request : withoutSearch(job.request),
      rowCount: job.rowCount,
      actorAdministratorId: await administratorIdOf(this.administrators, ctx.request),
      errorCode: null,
      createdAt: job.at,
      updatedAt: job.at,
    });
  }

  async byId(ctx: Ctx, id: string): Promise<OrderExportJob | undefined> {
    const row = await this.rows.findOne(scopeOf(ctx), { id });
    return row === null ? undefined : jobOf(row, await administratorIdOf(this.administrators, ctx.request));
  }

  async markRunning(ctx: Ctx, id: string, at: Date): Promise<void> {
    await this.patchOpen(scopeOf(ctx), id, { status: 'running', updatedAt: at });
  }

  async finish(ctx: Ctx, id: string, done: { readonly rowCount: number; readonly at: Date }): Promise<boolean> {
    const request = () => WITHOUT_SEARCH_SQL;
    const patch = { status: 'done', rowCount: done.rowCount, updatedAt: done.at, request } as const;
    return (await this.patchOpen(scopeOf(ctx), id, patch)) > 0;
  }

  fail(ctx: Ctx, id: string, failure: { readonly errorCode: string; readonly at: Date }): Promise<boolean> {
    return this.markFailed(scopeOf(ctx), id, failure);
  }

  /** Ends the scope's open row `id` as failed with `failure.errorCode`; false when there was none to end. */
  async markFailed(
    scope: TenantScope,
    id: string,
    failure: { readonly errorCode: string; readonly at: Date },
  ): Promise<boolean> {
    const { errorCode, at: updatedAt } = failure;
    const request = () => WITHOUT_SEARCH_SQL;
    return (await this.patchOpen(scope, id, { status: 'failed', errorCode, updatedAt, request })) > 0;
  }

  /** Records that the scope's open row `id` was handed to the queue again at `at`. */
  async touch(scope: TenantScope, id: string, at: Date): Promise<void> {
    await this.patchOpen(scope, id, { updatedAt: at });
  }

  private patchOpen(scope: TenantScope, id: string, patch: JobPatch): Promise<number> {
    return this.rows.update(scope, openRow(id), patch);
  }
}
