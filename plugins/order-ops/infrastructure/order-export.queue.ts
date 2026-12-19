import { IMPORTS_EXPORTS_QUEUE, type ImportsExportsJobData } from '@cod/plugin-catalog-import';
import { PlatformQueues } from '@cod/plugin-platform-jobs';
import { DURABLE_JOB_KINDS, durableJobId, IMPORTS_EXPORTS_JOB_KINDS } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import type { ExportContext } from '../application/export-context';
import type { OrderExportFileRef, OrderExportQueuePort } from '../domain/ports/order-export.port';

/** The queue catalog-import defines and order exports run on (D4207). */
export const IMPORTS_EXPORTS = IMPORTS_EXPORTS_QUEUE;

/** The queue payload of an export row: a durable id per row (`oex-<id>`), so a re-add is deduplicated. */
export function orderExportJobData(row: {
  readonly id: string;
  readonly businessId: string;
  readonly storeId: string;
}): ImportsExportsJobData {
  return {
    jobId: durableJobId(DURABLE_JOB_KINDS.orderExport, row.id),
    kind: IMPORTS_EXPORTS_JOB_KINDS.orderExport,
    recordId: row.id,
    businessId: row.businessId,
    storeId: row.storeId,
  };
}

/** {@link OrderExportQueuePort} on the `imports-exports` queue; the payload is a routing hint, the row the scope. */
@Injectable()
export class OrderExportQueue implements OrderExportQueuePort<ExportContext<RequestContext>> {
  constructor(private readonly queues: PlatformQueues) {}

  async enqueue(ctx: ExportContext<RequestContext>, ref: OrderExportFileRef): Promise<void> {
    await this.queues.add(
      IMPORTS_EXPORTS,
      orderExportJobData({ id: ref.exportId, businessId: ctx.businessId, storeId: ref.storeId }),
    );
  }
}
