import { isSnowflake, type OrderExportView } from '@cod/shared';
import { OrderExportNotFoundError } from '../domain/errors';
import { downloadNameOf, tellsPayout } from '../domain/order-export';
import type { OrderExportFilesPort, OrderExportJob, OrderExportJobsPort } from '../domain/ports/order-export.port';

/** What {@link OrderExportStatusService} reads through. */
export interface OrderExportStatusDeps<C> {
  readonly jobs: Pick<OrderExportJobsPort<C>, 'byId'>;
  readonly files: Pick<OrderExportFilesPort<C>, 'downloadUrl'>;
  readonly now?: () => Date;
}

/** What the caller may read back: the stores they see whole, and whether they see the payout of an order. */
export interface OrderExportReach {
  readonly storeIds: readonly string[];
  readonly deliveryStoreIds: readonly string[];
  readonly seesPayout: boolean;
}

/** A deliveries export whose request no longer reads may hold the payout, so it counts as telling it. */
function isReadable(job: OrderExportJob, reach: OrderExportReach): boolean {
  const deliveries = job.deliveries === true;
  const isTelling = job.request === null ? deliveries : tellsPayout(job.request);
  if (isTelling && !(job.isCallers && reach.seesPayout)) return false;
  return (deliveries ? reach.deliveryStoreIds : reach.storeIds).includes(job.storeId);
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
   * The export `id`, if it belongs to one of the reach's `storeIds`, or, a deliveries export, `deliveryStoreIds`; one
   * that tells the payout only for its requester, while they still see it (D6342).
   * @throws {@link OrderExportNotFoundError} for another store's, another business's, a missing or a malformed id
   */
  async status(ctx: C, id: string, reach: OrderExportReach): Promise<OrderExportView> {
    const job = isSnowflake(id) ? await this.deps.jobs.byId(ctx, id) : undefined;
    if (job === undefined || !isReadable(job, reach)) throw new OrderExportNotFoundError();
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
