import { isSnowflake, type OrderExportView } from '@cod/shared';
import { OrderExportNotFoundError } from '../domain/errors';
import { downloadNameOf } from '../domain/order-export';
import type { OrderExportFilesPort, OrderExportJobsPort } from '../domain/ports/order-export.port';

/** What {@link OrderExportStatusService} reads through. */
export interface OrderExportStatusDeps<C> {
  readonly jobs: Pick<OrderExportJobsPort<C>, 'byId'>;
  readonly files: Pick<OrderExportFilesPort<C>, 'downloadUrl'>;
  readonly now?: () => Date;
}

/**
 * "Where is my export" (`GET /orders/exports/:id`, D4209): the row of one of the caller's whole stores, with a fresh
 * presigned link once it is done (the link is made on each read, never stored).
 */
export class OrderExportStatusService<C> {
  private readonly now: () => Date;

  constructor(private readonly deps: OrderExportStatusDeps<C>) {
    this.now = deps.now ?? (() => new Date());
  }

  /**
   * The export `id`, if it belongs to one of `storeIds`, or, a deliveries export, to one of `deliveryStoreIds`.
   * @throws {@link OrderExportNotFoundError} for another store's, another business's, a missing or a malformed id
   */
  async status(
    ctx: C,
    storeIds: readonly string[],
    id: string,
    deliveryStoreIds: readonly string[] = [],
  ): Promise<OrderExportView> {
    const job = isSnowflake(id) ? await this.deps.jobs.byId(ctx, id) : undefined;
    const allowed = job?.deliveries === true ? deliveryStoreIds : storeIds;
    if (job === undefined || !allowed.includes(job.storeId)) throw new OrderExportNotFoundError();
    const { format } = job;
    const downloadUrl =
      job.status === 'done'
        ? await this.deps.files.downloadUrl(
            ctx,
            { storeId: job.storeId, exportId: id },
            {
              name: downloadNameOf(job.storeId, this.now(), job.deliveries),
              format,
            },
          )
        : null;
    return { id, status: job.status, format, rowCount: job.rowCount, downloadUrl, errorCode: job.errorCode };
  }
}
