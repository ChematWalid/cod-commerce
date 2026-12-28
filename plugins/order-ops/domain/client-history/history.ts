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
  readonly isLost: boolean;
  readonly count: number;
}

/** The order a history is asked about: whose phone it counts, and whether its phone is hidden (quota, P9.S1). */
export interface HistorySubject {
  readonly phoneE164: string;
  readonly isMasked: boolean;
}

/** A history the caller may not read: a masked order (D4305). */
export class ClientHistoryRefusedError extends DomainError {
  readonly code = ORDER_OPS_ERROR_CODES.CLIENT_HISTORY_REFUSED;
  constructor() {
    super('This client history cannot be read');
  }
}

/**
 * Checks a history may be read for `subject`.
 *
 * @throws {ClientHistoryRefusedError} for a masked order.
 */
export function assertHistoryReadable(subject: HistorySubject): void {
  if (subject.isMasked) throw new ClientHistoryRefusedError();
}

/** The counts of `byStatus` as the API reads them. */
export function clientHistoryOf(
  byStatus: readonly StatusCount[],
  latest: readonly ClientHistoryOrder[],
): ClientHistory {
  const countOf = (api: OrderStatus): number =>
    byStatus.filter(({ status }) => apiStatusOf(status) === api).reduce((sum, { count }) => sum + count, 0);
  const broughtBack = byStatus.filter(({ status, isLost }) => apiStatusOf(status) === 'returned' && !isLost);
  return {
    orders: byStatus.reduce((sum, { count }) => sum + count, 0),
    delivered: countOf('delivered'),
    returned: broughtBack.reduce((sum, { count }) => sum + count, 0),
    cancelled: countOf('canceled'),
    latest: [...latest],
  };
}
