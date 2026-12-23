import { OrderExports } from '@cod/plugin-order-ops';
import type { OrderExportView } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import type { DeliveryExportRequest, DeliveryExports } from '../domain/ports/delivery-exports.port';

/** {@link DeliveryExports} on order-ops' export job. */
@Injectable()
export class DeliveryExportsAdapter implements DeliveryExports<RequestContext> {
  constructor(private readonly exports: OrderExports) {}

  start(ctx: RequestContext, request: DeliveryExportRequest): Promise<OrderExportView> {
    return this.exports.startDeliveries(ctx, request);
  }
}
