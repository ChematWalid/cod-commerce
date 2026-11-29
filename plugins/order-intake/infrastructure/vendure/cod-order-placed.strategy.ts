import type { OrderPlacedStrategy, OrderState, RequestContext } from '@vendure/core';
import { COD_PENDING_STATE } from './cod-order-process';

/**
 * A COD order is placed when it becomes `Pending` (ADR 0009), not on payment authorization (Vendure's default): the
 * intake numbers it in the same transaction, right after.
 */
export class CodOrderPlacedStrategy implements OrderPlacedStrategy {
  shouldSetAsPlaced(_ctx: RequestContext, _fromState: OrderState, toState: OrderState): boolean {
    return toState === COD_PENDING_STATE;
  }
}
