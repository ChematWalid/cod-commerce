import { type StoreScope, useHeldPermissions } from '@cod/plugin-merchant-shell/shell-api';
import { OPEN_RETURN_PERMISSION_KEY } from '../constants';
import type { OrderDetailDto } from '../dto';
import { useExchangePrefill, useReturnable } from '../exchange-queries';
import { type OrderMenu, orderMenuOf } from '../model/menu';

/** What the More actions menu lists: the order's actions, plus what the exchange and return routes answer. */
export function useOrderMenu(scope: StoreScope | null, order: OrderDetailDto): OrderMenu {
  const held = useHeldPermissions(scope);
  const prefill = useExchangePrefill(scope, order.id, order.allowedActions.includes('exchange'));
  const returnable = useReturnable(scope, order.id, held.has(OPEN_RETURN_PERMISSION_KEY));
  return orderMenuOf(order.allowedActions, prefill.data, returnable.data);
}
