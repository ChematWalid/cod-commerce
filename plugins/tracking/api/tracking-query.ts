import {
  orderListQuerySchema,
  TRACKING_ERROR_CODES,
  trackingListQuerySchema,
  type OrderListQuery,
  type TrackingListQuery,
} from '@cod/shared';
import { TrackingRefusalError } from '../domain/errors';

/**
 * The page's query read twice: the order filters as `GET /orders` reads them, then tracking's own.
 *
 * @throws {TrackingRefusalError} `invalid-input`; zod's issues are dropped, since a search may hold a phone or a name.
 */
export function trackingQueryOf(query: unknown): { orders: OrderListQuery; tracking: TrackingListQuery } {
  const orders = orderListQuerySchema.safeParse(query ?? {});
  const tracking = trackingListQuerySchema.safeParse(query ?? {});
  if (!orders.success || !tracking.success) throw new TrackingRefusalError(TRACKING_ERROR_CODES.INVALID_INPUT);
  return { orders: orders.data, tracking: tracking.data };
}
