import type { OrderExportView, TrackingExportBody, OrderListQuery, TrackingListQuery } from '@cod/shared';

/** A deliveries export (D5205), its page state already read into order and tracking filters. */
export interface DeliveryExportRequest extends Omit<TrackingExportBody, 'query'> {
  readonly query: OrderListQuery;
  readonly tracking: TrackingListQuery;
}

export interface DeliveryExports<Ctx> {
  start(ctx: Ctx, request: DeliveryExportRequest): Promise<OrderExportView>;
}
