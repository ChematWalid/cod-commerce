import {
  apiStatusOf,
  type ClientHistory,
  type ClientHistoryOrder,
  type CodOrderState,
  DomainError,
  type OrderStatus,
} from '@cod/shared';
import { ORDER_OPS_ERROR_CODES } from '../constants';

/** How many of a buyer's orders are in one state. */
export interface StatusCount {
  readonly status: CodOrderState;
  readonly count: number;
}

/** The order a history is asked about: whose phone it counts, and whether its phone is hidden (quota, P9.S1). */
export interface HistorySubject {
  readonly phoneE164: string;
  readonly isMasked: boolean;
}

/** A history the caller may not read: a phone that is not the order's, or a masked order (D4305). */
export class ClientHistoryRefusedError extends DomainError {
  readonly code = ORDER_OPS_ERROR_CODES.CLIENT_HISTORY_REFUSED;
  constructor() {
    super('This client history cannot be read');
  }
}

/**
 * Checks a history may be read for `subject`; a `phone` the caller names must be the order's own, so a caller can
 * never count the orders of a phone they choose.
 *
 * @throws {ClientHistoryRefusedError} for a masked order or another phone.
 */
export function assertHistoryReadable(subject: HistorySubject, phone: string | undefined): void {
  if (subject.isMasked) throw new ClientHistoryRefusedError();
  if (phone !== undefined && phone !== subject.phoneE164) throw new ClientHistoryRefusedError();
}

/** The counts of `byStatus` as the API reads them: a partial delivery counts as delivered (ADR 0009 §2). */
export function clientHistoryOf(
  byStatus: readonly StatusCount[],
  latest: readonly ClientHistoryOrder[],
): ClientHistory {
  const countOf = (api: OrderStatus): number =>
    byStatus.filter(({ status }) => apiStatusOf(status) === api).reduce((sum, { count }) => sum + count, 0);
  return {
    orders: byStatus.reduce((sum, { count }) => sum + count, 0),
    delivered: countOf('delivered'),
    returned: countOf('returned'),
    cancelled: countOf('canceled'),
    latest: [...latest],
  };
}
