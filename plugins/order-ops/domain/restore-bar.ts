import { DomainError } from '@cod/shared';
import { ORDER_OPS_ERROR_CODES } from './constants';
import { type ActionOrder, isExchange } from './ports/order-actions.port';

export const RESTORE_REFUSAL_OF = {
  exchange: ORDER_OPS_ERROR_CODES.EXCHANGE_RESTORE_REFUSED,
  foundParcel: ORDER_OPS_ERROR_CODES.FOUND_PARCEL_RESTORE_REFUSED,
} as const;

export class RestoreRefusedError extends DomainError {
  constructor(readonly code: (typeof RESTORE_REFUSAL_OF)[keyof typeof RESTORE_REFUSAL_OF]) {
    super(`The cancelled order cannot be restored: ${code}`);
  }
}

export function assertMayBeRestored(order: Pick<ActionOrder, 'exchange' | 'foundParcelOfOrderId'>): void {
  if (isExchange(order)) throw new RestoreRefusedError(RESTORE_REFUSAL_OF.exchange);
  if (order.foundParcelOfOrderId !== null) throw new RestoreRefusedError(RESTORE_REFUSAL_OF.foundParcel);
}
