import type { OrderExportView } from '@cod/shared';
import type { DeliveryExportRequest, DeliveryExports } from '../domain/ports/delivery-exports.port';

/** The tracking page's export (D5205); the job checks reach and permissions itself, again in the worker. */
export class DeliveryExportService<Ctx> {
  constructor(private readonly exports: DeliveryExports<Ctx>) {}

  start(ctx: Ctx, request: DeliveryExportRequest): Promise<OrderExportView> {
    return this.exports.start(ctx, request);
  }
}
