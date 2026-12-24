import { z } from 'zod';
import { idSchema } from '../ids/id-schema';
import type { CodOrderState } from '../orders/status-map';

/** Most recent orders a client-history answer lists (D4305). */
export const CLIENT_HISTORY_LATEST_MAX = 10;

/**
 * `GET /orders/client-history`: keyed by order id, so a caller cannot probe phones (D4305) and no phone is ever in the
 * URL, where access logs and browser history would keep it.
 */
export const clientHistoryQuerySchema = z.strictObject({ orderId: idSchema });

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
