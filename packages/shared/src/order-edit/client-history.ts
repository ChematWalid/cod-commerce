import { z } from 'zod';
import { idSchema } from '../ids/id-schema';
import type { CodOrderState } from '../orders/status-map';
import { buyerPhoneSchema } from '../phone/phone';

/** Most recent orders a client-history answer lists (D4305). */
export const CLIENT_HISTORY_LATEST_MAX = 10;

/**
 * `GET /orders/client-history`: keyed by order id, so a caller cannot probe phones (D4305). A `phone` is accepted only
 * as a check: the server refuses it unless it is the order's own.
 */
export const clientHistoryQuerySchema = z.strictObject({ orderId: idSchema, phone: buyerPhoneSchema.optional() });

/** One order of a buyer's history. */
export interface ClientHistoryOrder {
  id: string;
  orderNumber: string | null;
  status: CodOrderState;
  total: number;
  createdAt: string;
}

/** A buyer's orders across the business, counted by phone; `latest` holds only orders the caller may reach. */
export interface ClientHistory {
  orders: number;
  delivered: number;
  returned: number;
  cancelled: number;
  latest: ClientHistoryOrder[];
}
